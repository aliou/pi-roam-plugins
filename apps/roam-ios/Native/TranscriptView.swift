import SwiftUI
import UIKit

struct TranscriptView: UIViewControllerRepresentable {
  let insets: EdgeInsets
  let session: String
  let rows: [TranscriptRow]
  let colors: ShellTheme.Colors?
  let moreMessages: Bool
  @Binding var target: String?
  let actions: TranscriptActions
  let loadOlder: () async -> Void

  func makeUIViewController(context: Context) -> TranscriptController { TranscriptController() }

  func updateUIViewController(_ controller: TranscriptController, context: Context) {
    controller.actions = actions
    controller.loadOlder = moreMessages ? loadOlder : nil
    controller.inset(top: insets.top, bottom: insets.bottom)
    controller.show(rows, session: session, colors: colors,
      style: TranscriptStyle(colors, category: UIContentSizeCategory(context.environment.dynamicTypeSize)))
    if let target, controller.scroll(to: target) { Task { self.target = nil } }
  }
}

final class TranscriptController: UIViewController, UICollectionViewDelegate {
  var actions = TranscriptActions()
  var loadOlder: (() async -> Void)?

  private lazy var collection: UICollectionView = {
    var list = UICollectionLayoutListConfiguration(appearance: .plain)
    list.showsSeparators = false
    list.backgroundColor = .clear
    return UICollectionView(frame: .zero, collectionViewLayout: UICollectionViewCompositionalLayout.list(using: list))
  }()
  private lazy var source = makeSource()
  private let latest = UIButton(configuration: .glass())
  private var rows: [String: TranscriptRow] = [:]
  private var order: [String] = []
  private var session: String?
  private var colors: ShellTheme.Colors?
  private var style = TranscriptStyle(nil, category: .large)
  private var following = true
  private var expanded: Set<String> = []
  private lazy var latestBottom = latest.bottomAnchor.constraint(equalTo: view.bottomAnchor)
  private var loading = false

  override func viewDidLoad() {
    super.viewDidLoad()
    collection.delegate = self
    collection.backgroundColor = .clear
    collection.keyboardDismissMode = .interactive
    collection.alwaysBounceVertical = true
    collection.allowsSelection = false
    collection.accessibilityIdentifier = "transcript"
    collection.contentInsetAdjustmentBehavior = .never
    latest.configuration?.image = UIImage(systemName: "arrow.down", withConfiguration: UIImage.SymbolConfiguration(textStyle: .body))
    latest.configuration?.cornerStyle = .capsule
    latest.accessibilityLabel = "Jump to latest messages"
    latest.alpha = 0
    latest.addAction(UIAction { [weak self] _ in self?.followLatest(animated: true) }, for: .primaryActionTriggered)
    for view in [collection, latest] {
      view.translatesAutoresizingMaskIntoConstraints = false
      self.view.addSubview(view)
    }
    NSLayoutConstraint.activate([
      collection.topAnchor.constraint(equalTo: view.topAnchor), collection.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      collection.leadingAnchor.constraint(equalTo: view.leadingAnchor), collection.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      latest.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
      latestBottom,
      latest.widthAnchor.constraint(equalToConstant: 44), latest.heightAnchor.constraint(equalToConstant: 44),
    ])
    setContentScrollView(collection)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    if following, !collection.isTracking, !collection.isDecelerating { pinToEnd() }
  }

  func inset(top: CGFloat, bottom: CGFloat) {
    loadViewIfNeeded()
    let change = bottom - collection.contentInset.bottom
    collection.contentInset.top = top
    collection.verticalScrollIndicatorInsets.top = top
    guard abs(change) > 0.5 else { return }
    collection.contentInset.bottom = bottom
    collection.verticalScrollIndicatorInsets.bottom = bottom
    latestBottom.constant = -bottom - 8
    guard !collection.isTracking else { return }
    if following { pinToEnd() }
    else { collection.contentOffset.y = min(max(collection.contentOffset.y + change, -top), endOffset) }
  }

  func show(_ next: [TranscriptRow], session: String, colors: ShellTheme.Colors?, style: TranscriptStyle) {
    loadViewIfNeeded()
    let switched = self.session != session
    let restyled = self.style != style
    self.session = session
    self.style = style
    self.colors = colors
    let ids = next.map(\.id)
    let changed = next.filter { row in rows[row.id].map { restyled || $0 != row } ?? false }.map(\.id)
    guard switched || ids != order || !changed.isEmpty else { return }
    let sent = !switched && !order.isEmpty && next.last { if case .user = $0.content { true } else { false } }
      .map { !order.contains($0.id) && ids.firstIndex(of: $0.id)! >= order.count - 1 } == true
    rows = Dictionary(next.map { ($0.id, $0) }, uniquingKeysWith: { _, last in last })
    if switched || sent { following = true }
    let anchor = following ? nil : firstVisible()
    order = ids
    var snapshot = NSDiffableDataSourceSnapshot<Int, String>()
    snapshot.appendSections([0])
    snapshot.appendItems(ids)
    snapshot.reconfigureItems(changed)
    source.apply(snapshot, animatingDifferences: false)
    collection.layoutIfNeeded()
    if following { pinToEnd() }
    else if let anchor { restore(anchor) }
    updateLatest()
  }

  private func expand(_ id: String) {
    expanded.insert(id)
    following = false
    let anchor = firstVisible()
    var snapshot = source.snapshot()
    snapshot.reconfigureItems([id])
    source.apply(snapshot, animatingDifferences: false)
    collection.layoutIfNeeded()
    if let anchor { restore(anchor) }
  }

  func scroll(to message: String) -> Bool {
    guard let index = order.firstIndex(where: { rows[$0]?.contains(message) == true }) else { return false }
    following = false
    collection.scrollToItem(at: IndexPath(item: index, section: 0), at: .centeredVertically, animated: false)
    collection.layoutIfNeeded()
    collection.scrollToItem(at: IndexPath(item: index, section: 0), at: .centeredVertically, animated: false)
    updateLatest()
    return true
  }

  private var endOffset: CGFloat {
    max(-collection.adjustedContentInset.top,
      collection.contentSize.height + collection.adjustedContentInset.bottom - collection.bounds.height)
  }

  private func pinToEnd() {
    guard collection.bounds.height > 0, !order.isEmpty else { return }
    for _ in 0..<3 {
      let end = endOffset
      guard abs(collection.contentOffset.y - end) > 0.5 else { return }
      collection.contentOffset.y = end
      collection.layoutIfNeeded()
    }
  }

  private func followLatest(animated: Bool) {
    following = true
    if animated { collection.setContentOffset(CGPoint(x: 0, y: endOffset), animated: true) } else { pinToEnd() }
    updateLatest()
  }

  private func firstVisible() -> (id: String, offset: CGFloat)? {
    let top = collection.contentOffset.y + collection.adjustedContentInset.top
    return collection.indexPathsForVisibleItems.sorted().lazy.compactMap { path in
      guard let frame = self.collection.layoutAttributesForItem(at: path)?.frame, frame.maxY > top,
        self.order.indices.contains(path.item) else { return nil }
      return (self.order[path.item], frame.minY - self.collection.contentOffset.y)
    }.first
  }

  private func restore(_ anchor: (id: String, offset: CGFloat)) {
    guard let index = order.firstIndex(of: anchor.id) else { return }
    for _ in 0..<2 {
      guard let frame = collection.layoutAttributesForItem(at: IndexPath(item: index, section: 0))?.frame else { return }
      let change = frame.minY - collection.contentOffset.y - anchor.offset
      guard abs(change) > 0.5 else { return }
      collection.contentOffset.y += change
      collection.layoutIfNeeded()
    }
  }

  private func updateLatest() {
    let visible = !following && endOffset - collection.contentOffset.y > 120
    guard (latest.alpha == 1) != visible else { return }
    UIView.animate(withDuration: 0.2) { self.latest.alpha = visible ? 1 : 0 }
  }

  func scrollViewWillBeginDragging(_ scrollView: UIScrollView) { following = false }

  func scrollViewDidScroll(_ scrollView: UIScrollView) { updateLatest() }

  func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
    if !decelerate { settle() }
  }

  func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) { settle() }

  func scrollViewDidEndScrollingAnimation(_ scrollView: UIScrollView) { if following { pinToEnd() } }

  private func settle() {
    following = endOffset - collection.contentOffset.y < 24
    updateLatest()
  }

  func collectionView(_ collectionView: UICollectionView, willDisplay cell: UICollectionViewCell, forItemAt indexPath: IndexPath) {
    guard indexPath.item < 4, !loading, let loadOlder else { return }
    loading = true
    Task {
      await loadOlder()
      loading = false
    }
  }

  private func makeSource() -> UICollectionViewDiffableDataSource<Int, String> {
    let answer = UICollectionView.CellRegistration<TranscriptAnswerCell, String> { [weak self] cell, _, id in
      guard let self, case .answer(let entry, let finished)? = rows[id]?.content else { return }
      cell.show(entry, finished: finished, style: style, actions: actions)
    }
    let user = UICollectionView.CellRegistration<TranscriptUserCell, String> { [weak self] cell, _, id in
      guard let self, case .user(let entry)? = rows[id]?.content else { return }
      cell.show(entry, style: style, actions: actions, collapsed: entry.text.count > 900 && !expanded.contains(id)) { [weak self] in
        self?.expand(id)
      }
    }
    let other = UICollectionView.CellRegistration<UICollectionViewCell, String> { [weak self] cell, _, id in
      guard let self, let content = rows[id]?.content else { return }
      cell.contentConfiguration = UIHostingConfiguration { self.hosted(content) }
        .margins(.horizontal, 20).margins(.vertical, 4)
    }
    return UICollectionViewDiffableDataSource(collectionView: collection) { [weak self] view, path, id in
      switch self?.rows[id]?.content {
      case .answer: view.dequeueConfiguredReusableCell(using: answer, for: path, item: id)
      case .user: view.dequeueConfiguredReusableCell(using: user, for: path, item: id)
      default: view.dequeueConfiguredReusableCell(using: other, for: path, item: id)
      }
    }
  }

  @ViewBuilder private func hosted(_ content: TranscriptRow.Content) -> some View {
    switch content {
    case .thought(let entry, let open): TranscriptThoughtRow(entry: entry, colors: colors, open: open)
    case .activity(let activity):
      TranscriptActivityRow(activity: activity, colors: colors) { [weak self] in self?.actions.steps(activity) }
    case .queued(let message):
      TranscriptQueuedRow(message: message, colors: colors) { [weak self] in self?.actions.queue(message, $0) }
    case .loading: ProgressView().frame(maxWidth: .infinity, minHeight: 240)
    case .empty:
      ContentUnavailableView("A fresh start", systemImage: "bubble.left.and.text.bubble.right",
        description: Text("Ask a question or give Pi a task."))
        .frame(minHeight: 360)
    case .user, .answer: EmptyView()
    }
  }
}
