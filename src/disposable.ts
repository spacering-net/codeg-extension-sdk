/** Something registered that can be undone: a handler, a listener. */
export interface Disposable {
  /** Undoes the registration. Calling it again does nothing. */
  dispose(): void
}
