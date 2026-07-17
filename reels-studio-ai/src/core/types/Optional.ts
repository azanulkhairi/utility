export class Optional<T> {
  private constructor(private readonly _value: T | null) {}

  public static some<T>(value: T): Optional<T> {
    return new Optional<T>(value);
  }

  public static none<T>(): Optional<T> {
    return new Optional<T>(null);
  }

  public get isPresent(): boolean {
    return this._value !== null;
  }

  public get isEmpty(): boolean {
    return this._value === null;
  }

  public get value(): T {
    if (this._value === null) {
      throw new Error('Cannot access value of an empty optional');
    }
    return this._value;
  }

  public orElse(defaultValue: T): T {
    return this._value !== null ? this._value : defaultValue;
  }

  public map<U>(fn: (value: T) => U): Optional<U> {
    if (this._value !== null) {
      return Optional.some(fn(this._value));
    }
    return Optional.none<U>();
  }

  public flatMap<U>(fn: (value: T) => Optional<U>): Optional<U> {
    if (this._value !== null) {
      return fn(this._value);
    }
    return Optional.none<U>();
  }
}
