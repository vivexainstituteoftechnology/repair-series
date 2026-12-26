"use client";

import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { reportClientError } from "@/lib/telemetry/error-reporter";

type Props = {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  app?: string;
};

type State = {
  hasError: boolean;
  message: string;
};

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: String(error?.message || "Something went wrong while loading this section."),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    reportClientError({
      app: this.props.app || "website",
      message: error?.message || "React ErrorBoundary caught exception",
      stack: `${error?.stack || ""}\n${info?.componentStack || ""}`.slice(0, 2000),
      errorCode: "REACT_ERROR_BOUNDARY",
    });
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="my-6 rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center">
        <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-rose-100 text-rose-600">
          <AlertTriangle className="size-5" />
        </div>
        <h3 className="text-base font-bold text-slate-900">
          {this.props.fallbackTitle || "Unable to display this section"}
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
          {this.props.fallbackMessage || this.state.message}
        </p>
        <button
          type="button"
          onClick={this.handleRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition active:scale-[0.98] hover:bg-slate-800"
        >
          <RefreshCw className="size-3.5" />
          Retry
        </button>
      </div>
    );
  }
}
