import { Component } from 'react';
import type { ReactNode } from 'react';

export default class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="container verified-status" role="alert">
      <h1>This page couldn’t load.</h1>
      <p>Reload to give it another try.</p>
      <button className="button outline" type="button" onClick={() => window.location.reload()}>Reload page</button>
    </section>;
  }
}
