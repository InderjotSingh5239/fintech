import React from "react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "An unexpected rendering error occurred.",
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[320px] rounded-xl bg-dark-surface-container-low border border-dark-error/40 p-6 flex flex-col items-center justify-center text-center gap-4">
          <div className="w-11 h-11 rounded-full bg-dark-error-container text-dark-on-error-container flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              warning
            </span>
          </div>
          <div className="max-w-md flex flex-col gap-1">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              View Encountered an Error
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {this.state.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: "" });
              this.props.onReset?.();
            }}
            className="px-4 py-2 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 cursor-pointer"
          >
            Recover View
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
