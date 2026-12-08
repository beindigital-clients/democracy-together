'use client';

import { Component, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  cloudErrorCode,
  isUnauthenticated,
  messageForCode,
} from '@/lib/cloud/errors';

// A Convex QUERY that is refused throws while it renders. The cloud queries
// refuse in two cases a guest can meet: the session ended (`UNAUTHENTICATED`)
// and the folder or document was deleted or moved meanwhile (`NOT_FOUND`).
// This boundary catches both. The first signs the guest out; the second shows
// the sentence and offers a way back, instead of a blank page.
type Props = {
  children: ReactNode;
  /** Called when the refusal is a missing session. */
  onUnauthenticated: () => void;
  /** Label of the way back and what it does (back to the root, close…). */
  resetLabel: string;
  onReset: () => void;
};

type State = { error: unknown; failed: boolean };

export class CloudBoundary extends Component<Props, State> {
  state: State = { error: null, failed: false };

  static getDerivedStateFromError(error: unknown): State {
    return { error, failed: true };
  }

  componentDidCatch(error: unknown) {
    if (isUnauthenticated(error)) this.props.onUnauthenticated();
  }

  private reset = () => {
    this.setState({ error: null, failed: false });
    this.props.onReset();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="rounded-md border border-line bg-surface p-5 text-sm"
      >
        <p className="text-bar-5">
          {messageForCode(cloudErrorCode(this.state.error))}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={this.reset}
        >
          {this.props.resetLabel}
        </Button>
      </div>
    );
  }
}
