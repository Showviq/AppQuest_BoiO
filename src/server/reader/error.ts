/** A refusal the reader may see, with its HTTP status. */
export class ReaderError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
