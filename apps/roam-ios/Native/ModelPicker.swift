import SwiftUI

struct ModelPicker: View {
  @Environment(\.dismiss) private var dismiss
  @FocusState private var searching: Bool
  @State var query = ""
  @State private var sourceID: String?
  @State private var searchSourceID: String?
  let catalog: ModelCatalog
  let selected: ModelReference?
  let thinking: String?
  let colors: ShellTheme.Colors?
  var focusSearch = false
  var previewCounts: [String: Int] = [:]
  var previewSearch: (query: String, rows: [PickerModel], total: Int, filters: [String: String])? = nil
  let choose: (PickerModel, String?) -> Void

  private var accent: Color { colors?[\.accent] ?? .accentColor }
  private var muted: Color { colors?[\.secondary] ?? .secondary }
  private var searchMode: Bool { searching || !query.isEmpty }
  private var source: ModelCatalog.Source? { catalog.sources.first { $0.id == sourceID } }
  private var model: PickerModel? { catalog.models.first { $0.id == selected } }
  private var placeholder: String { "Search \(catalog.sources.reduce(0) { $0 + count($1) }) models" }
  private var searchFixture: (query: String, rows: [PickerModel], total: Int, filters: [String: String])? {
    previewSearch?.query == query ? previewSearch : nil
  }
  private var matches: [PickerModel] {
    rankModels(searchFixture?.rows ?? catalog.models, query: query, recent: catalog.recent)
  }

  var body: some View {
    GeometryReader { area in
      RoamBottomSheet(colors: colors, title: "model picker", handleID: "modelPickerHandle", locked: false,
        height: area.size.height, radius: searchMode ? 20 : 38) {
        header
        searchField
        if catalog.status == .ready, searchMode, !matches.isEmpty { searchFilters(matches) }
        ScrollView {
          VStack(alignment: .leading, spacing: 0) {
            switch catalog.status {
            case .loading: ProgressView("Loading models…").padding(.top, 16)
            case .failed: status(catalog.issue ?? "Couldn’t load models.")
            case .ready: results
            }
          }
          .padding(.horizontal, 16)
          .padding(.bottom, 12)
        }
        .scrollBounceBehavior(.basedOnSize)
        if !searchMode, let model, model.thinkingLevels.count > 1 { thinkingBar(model) }
      }
    }
    .foregroundStyle(colors?[\.text] ?? .primary)
    .task { if focusSearch { searching = true } }
    .onChange(of: query) { searchSourceID = nil }
  }

  private var header: some View {
    ZStack {
      Text(searchMode ? "Model" : source?.name ?? "Model").font(.headline)
        .lineLimit(1).padding(.horizontal, 52).accessibilityAddTraits(.isHeader)
      HStack {
        Button {
          if source != nil && !searchMode { sourceID = nil } else { dismiss() }
        } label: {
          Image(systemName: source != nil && !searchMode ? "chevron.left" : "xmark")
            .frame(width: 44, height: 44).shellControl(colors).contentShape(Rectangle())
        }
        .accessibilityLabel(source != nil && !searchMode ? "Back" : "Close")
        .buttonStyle(.plain)
        Spacer()
      }
    }
    .padding(.horizontal, 16)
    .padding(.bottom, 10)
  }

  private var searchField: some View {
    HStack(spacing: 6) {
      Image(systemName: "magnifyingglass").foregroundStyle(muted).accessibilityHidden(true)
      TextField("Search models", text: $query, prompt: Text(placeholder).foregroundStyle(muted))
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
        .tint(accent)
        .focused($searching)
        .accessibilityIdentifier("modelSearch")
      if !query.isEmpty {
        Button { query = "" } label: {
          Image(systemName: "xmark.circle.fill").frame(width: 44, height: 44).contentShape(Rectangle())
        }.accessibilityLabel("Clear search").buttonStyle(.plain).foregroundStyle(muted)
      }
    }
    .frame(minHeight: 44)
    .padding(.horizontal, 12)
    .shellControl(colors)
    .padding(.horizontal, 16)
    .padding(.bottom, 10)
  }

  @ViewBuilder private var results: some View {
    if searchMode && !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      if matches.isEmpty { status("No matching models") } else {
        let selected = catalog.sources.first { $0.id == searchSourceID }
        let ids = selected.map { Set($0.models.map(\.id)) }
        modelRows(matches.filter { ids?.contains($0.id) ?? true })
      }
    } else if let source, !searchMode {
      if let issue = source.issue { status(issue) } else { modelRows(source.models) }
    } else {
      if !catalog.recent.isEmpty {
        section("Recent")
        modelRows(catalog.recent).padding(.bottom, 12)
      }
      if catalog.sources.isEmpty { status("No models are offered here") } else {
        section("Browse by source")
        sourceRows
      }
    }
  }

  private var sourceRows: some View {
    VStack(spacing: 0) {
      ForEach(catalog.sources) { source in
        Button { sourceID = source.id; searching = false } label: {
          HStack(spacing: 8) {
            Text(source.name)
            Spacer()
            Text(source.issue ?? String(count(source))).foregroundStyle(muted)
            if source.issue == nil { accessory("chevron.right") }
          }
          .frame(minHeight: 52)
          .padding(.horizontal, 16)
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(source.issue != nil)
        if source.id != catalog.sources.last?.id { rowDivider }
      }
    }
    .shellControl(colors, radius: 14)
  }

  private func modelRows(_ rows: [PickerModel]) -> some View {
    LazyVStack(spacing: 0) {
      ForEach(rows) { model in
        Button { pick(model, thinking: nil) } label: {
          HStack {
            VStack(alignment: .leading, spacing: 2) {
              Text(model.name)
              Text(model.source).font(.subheadline).foregroundStyle(muted)
            }
            Spacer()
            if model.id == selected { accessory("checkmark") }
          }
          .frame(minHeight: 58)
          .padding(.horizontal, 16)
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(model.id == selected ? .isSelected : [])
        .accessibilityIdentifier("model-\(model.provider)-\(model.model)")
        if model.id != rows.last?.id { rowDivider }
      }
    }
    .shellControl(colors, radius: 14)
  }

  private func searchFilters(_ matches: [PickerModel]) -> some View {
    let matching = Set(matches.map(\.id))
    return ScrollView(.horizontal) {
      HStack(spacing: 8) {
        filter("All \(searchFixture?.total ?? matches.count)", id: nil)
        ForEach(catalog.sources) { source in
          let count = source.models.filter { matching.contains($0.id) }.count
          if count > 0 {
            filter(searchFixture?.filters[source.id] ?? "\(source.name) \(count)", id: source.id)
          }
        }
      }
    }
    .scrollIndicators(.hidden)
    .contentMargins(.horizontal, 16, for: .scrollContent)
    .padding(.bottom, 5)
  }

  private func filter(_ label: String, id: String?) -> some View {
    let active = searchSourceID == id
    return Button { searchSourceID = id } label: {
      Text(label).font(.footnote.weight(.semibold)).padding(.horizontal, 12)
        .frame(height: 34)
        .foregroundStyle(active ? colors?[\.canvas] ?? .black : muted)
        .shellControl(colors, fill: active ? colors?[\.text] ?? .primary : nil)
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(active ? .isSelected : [])
  }

  private func thinkingBar(_ model: PickerModel) -> some View {
    VStack(spacing: 8) {
      HStack {
        Text("Thinking").fontWeight(.semibold)
        Spacer()
        Text("Only the levels this model has")
      }
      .font(.footnote).foregroundStyle(muted)
      HStack(spacing: 0) {
        ForEach(model.thinkingLevels, id: \.self) { level in
          let active = level == thinking
          Button { pick(model, thinking: level) } label: {
            Text(level.capitalized).font(.subheadline.weight(.semibold))
              .frame(maxWidth: .infinity, minHeight: 36)
              .background(active ? colors?[\.text] ?? .primary : .clear, in: RoundedRectangle(cornerRadius: 9))
              .foregroundStyle(active ? colors?[\.canvas] ?? .black : muted)
              .frame(minHeight: 44).contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .accessibilityAddTraits(active ? .isSelected : [])
        }
      }
      .padding(.horizontal, 3)
      .shellControl(colors, radius: 10)
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    .overlay(alignment: .top) { Divider() }
  }

  private func pick(_ model: PickerModel, thinking: String?) {
    choose(model, thinking)
    dismiss()
  }

  private func section(_ name: String) -> some View {
    Text(name).font(.footnote.weight(.semibold)).foregroundStyle(muted)
      .frame(minHeight: 34).padding(.horizontal, 4).accessibilityAddTraits(.isHeader)
  }

  private func status(_ text: String) -> some View {
    Text(text).font(.subheadline).foregroundStyle(muted).padding(.vertical, 16)
  }

  private func accessory(_ symbol: String) -> some View {
    Image(systemName: symbol).font(.footnote.weight(.semibold))
      .foregroundStyle(symbol == "checkmark" ? accent : muted).accessibilityHidden(true)
  }

  private var rowDivider: some View { Divider().padding(.leading, 16) }

  private func count(_ source: ModelCatalog.Source) -> Int { previewCounts[source.id] ?? source.models.count }
}
