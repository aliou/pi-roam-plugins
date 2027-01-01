import SwiftUI

struct TranscriptOutlineView: View {
  let messages: [RoamTranscriptEntry]
  let onSelect: (String) -> Void

  @Environment(\.dismiss) private var dismiss
  @State private var query = ""

  private var results: [RoamTranscriptEntry] {
    let prompts = messages.filter { $0.role == "user" }
    guard !query.isEmpty else { return prompts }
    return prompts.filter { $0.text.localizedCaseInsensitiveContains(query) }
  }

  var body: some View {
    NavigationStack {
      List(results) { message in
        Button {
          onSelect(message.id)
          dismiss()
        } label: {
          HStack(alignment: .top) {
            Text(message.text)
              .foregroundStyle(.primary)
              .lineLimit(3)
              .multilineTextAlignment(.leading)
            Spacer()
            Image(systemName: "arrow.up.left")
              .font(.footnote.weight(.semibold))
              .foregroundStyle(.secondary)
          }
          .padding(.vertical, 5)
        }
      }
      .overlay {
        if results.isEmpty {
          ContentUnavailableView.search(text: query)
        }
      }
      .navigationTitle("Outline")
      .navigationBarTitleDisplayMode(.inline)
      .searchable(text: $query, prompt: "Find a message")
      .toolbar {
        ToolbarItem(placement: .topBarTrailing) {
          Button("Done") { dismiss() }
        }
      }
    }
    .presentationDetents([.medium, .large])
  }
}
