export type PreviewSession = {
  id: string;
  name: string;
  working: boolean;
};

export type PreviewClient = {
  showSession: (id: string) => void;
  submit: (text: string) => void;
  stop: () => void;
  scrollToMessage: (id: string) => void;
  scrollToBottom: () => void;
};

declare global {
  interface Window {
    roamPreview?: PreviewClient;
  }
}
