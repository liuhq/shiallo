export type Span = {
  start: number
  end: number
}

export type WithSpan<T> = { span: Span } & T

export const AtomKind = {
  // Literals
  Bool: "Bool",
  Number: "Number",
  String: "String",

  // Symbols
  Symbol: "Symbol",
  MacroSymbol: "MacroSymbol",

  // Shapes
  ShapeSymbol: "ShapeSymbol",
  AnyShape: "AnyShape",
} as const

export type AtomKindType = keyof typeof AtomKind

export const TokenKind = {
  ...AtomKind,

  // Structural tokens
  LParen: "LParen",
  RParen: "RParen",
  LBracket: "LBracket",
  RBracket: "RBracket",
  LBrace: "LBrace",
  RBrace: "RBrace",

  // Reader prefixes
  Quote: "Quote",
  Quasiquote: "Quasiquote",
  Unquote: "Unquote",
  UnquoteSplicing: "UnquoteSplicing",
  AtSign: "AtSign",
  Colon: "Colon",

  EOF: "EOF",
} as const

export type TokenKindType = keyof typeof TokenKind

export interface Token {
  kind: TokenKindType
  span: Span
  raw: string
}

export type AtomToken = Token & {
  kind: AtomKindType
}

const fixedKinds = new Map<string, TokenKindType>([
  ["(", TokenKind.LParen],
  [")", TokenKind.RParen],
  ["[", TokenKind.LBracket],
  ["]", TokenKind.RBracket],
  ["{", TokenKind.LBrace],
  ["}", TokenKind.RBrace],
  ["'", TokenKind.Quote],
  ["`", TokenKind.Quasiquote],
  [",", TokenKind.Unquote],
  [",@", TokenKind.UnquoteSplicing],
  ["@", TokenKind.AtSign],
])

const nameSegment = /^[A-Za-z_][A-Za-z0-9_-]*$/
const decimal = /^[+-]?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/

export const isNameSegment = (raw: string): boolean => nameSegment.test(raw)
const isBooleanLiteral = (raw: string): boolean => raw === "#t" || raw === "#f"

const classifyAtom = (raw: string): AtomKindType => {
  if (isBooleanLiteral(raw)) {
    return TokenKind.Bool
  }
  if (decimal.test(raw)) {
    return TokenKind.Number
  }

  if (raw.startsWith("#") && isNameSegment(raw.slice(1))) {
    return TokenKind.MacroSymbol
  }
  if (raw.startsWith("#")) {
    throw new SyntaxError(`Invalid prefixed name: ${raw}`)
  }

  return TokenKind.Symbol
}

export function tokenize(source: string): Token[] {
  let cursor = 0
  const cursorForward = (step = 1) => (cursor += step)

  const tokens: Token[] = []

  const endline = "\r\n"
  const whitespace = " \t" + endline

  const peek = (ahead = 0): string | undefined => source[cursor + ahead]

  const scanWhile = (matches: (ch: string) => boolean): void => {
    let ch = peek()
    while (ch !== undefined && matches(ch)) {
      cursorForward()
      ch = peek()
    }
  }

  const skipTrivia = (): void => {
    scanWhile((ch) => whitespace.includes(ch))

    while (peek() === ";") {
      // Consume the comment, stopping before the line break or at EOF.
      scanWhile((ch) => !endline.includes(ch))
      // Skip the line break and whitespace. Stop before the first non-whitespace character or at EOF.
      scanWhile((ch) => whitespace.includes(ch))
    }
  }

  const scanString = (start: number): void => {
    // Consume the opening quote.
    cursorForward()

    while (cursor < source.length) {
      const ch = source[cursor]
      cursorForward()

      if (ch === '"') {
        return
      }

      // Consume the next character as part of an escape sequence like `\"`.
      if (ch === "\\" && cursor < source.length) {
        cursorForward()
      }
    }

    throw new SyntaxError(`Unclosed string, starting at ${start}`)
  }

  const isBoundary = (ch: string): boolean =>
    whitespace.includes(ch) || ch === '"' || ch === ";" || ch === ":" || fixedKinds.has(ch)

  const scanAtom = (): void => {
    scanWhile((ch) => !isBoundary(ch))
    if (peek() === ":") {
      throw new SyntaxError(`Expected a delimiter before : at ${cursor}`)
    }
  }

  const scanShape = (start: number): TokenKindType => {
    cursorForward()
    if (peek() === ":") {
      cursorForward()
      const next = peek()
      if (next !== undefined && (next === ":" || !isBoundary(next))) {
        throw new SyntaxError(`Expected a delimiter after :: at ${cursor}`)
      }
      return TokenKind.AnyShape
    }

    scanAtom()
    if (isNameSegment(source.slice(start + 1, cursor))) {
      return TokenKind.ShapeSymbol
    }

    // Leave the operand for the next token.
    cursor = start + 1
    return TokenKind.Colon
  }

  const nextToken = (): Token | undefined => {
    skipTrivia()

    const ch = peek()
    if (ch === undefined) {
      return undefined
    }

    const start = cursor
    const candidateText = ch === "," && peek(1) === "@" ? ",@" : ch
    let kind = fixedKinds.get(candidateText)

    if (kind !== undefined) {
      cursorForward(candidateText.length)
    } else if (ch === '"') {
      scanString(start)
      kind = TokenKind.String
    } else if (ch === ":") {
      kind = scanShape(start)
    } else {
      scanAtom()
    }

    const raw = source.slice(start, cursor)

    return {
      kind: kind ?? classifyAtom(raw),
      raw,
      span: { start, end: cursor },
    }
  }

  for (let token = nextToken(); token !== undefined; token = nextToken()) {
    tokens.push(token)
  }

  tokens.push({
    kind: TokenKind.EOF,
    raw: "",
    span: { start: source.length, end: source.length },
  })

  return tokens
}
