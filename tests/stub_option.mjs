/**
 * A stand-in for the browser's Option constructor, for page code that builds
 * select options with new Option(text, value). VerifyDesk's page builds none,
 * but the harness installs it so an accidental use fails loudly, not silently.
 */
export class StubOption {
  constructor(text, value) {
    this.text = text;
    this.value = value;
  }
}
