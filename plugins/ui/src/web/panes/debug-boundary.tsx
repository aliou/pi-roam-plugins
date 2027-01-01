import { Component, type ReactNode } from "react";

export class DebugBoundary extends Component<
  { children: ReactNode },
  { error: Error | undefined }
> {
  override state: { error: Error | undefined } = { error: undefined };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    console.error(
      "AD-DEBUG boundary caught:",
      error.message,
      "\nCOMPONENT STACK:",
      info.componentStack,
    );
  }
  render() {
    if (this.state.error !== undefined) {
      return <div data-ad-debug-crash="">view crashed (see console)</div>;
    }
    return this.props.children;
  }
}
