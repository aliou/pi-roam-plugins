export type Palette = {
  readonly key: string;
  readonly name: string;
  readonly appearance: "dark" | "light";
  readonly background: string;
  readonly foreground: string;
  readonly raised: string;
  readonly border: string;
  readonly accent: string;
  readonly error: string;
  readonly warning: string;
  readonly ok: string;
  readonly comment: string;
  readonly function: string;
  readonly keyword: string;
  readonly number: string;
  readonly string: string;
  readonly type: string;
  readonly accents: readonly [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
};
