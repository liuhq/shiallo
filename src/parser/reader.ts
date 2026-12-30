import {
  AtomKind,
  type AtomToken,
  isNameSegment,
  type Token,
  TokenKind,
  type TokenKindType,
  type WithSpan,
} from "../lexer.ts"

export const GroupKind = {
  Paren: "Paren",
  Bracket: "Bracket",
  Brace: "Brace",
} as const

export type GroupKindType = keyof typeof GroupKind

export type ShapeBody = WithSpan<{ form: Form; suffix?: ShapeBody }>

export type Form =
  | AtomToken
  | (ShapeBody & { kind: "Shape" })
  | WithSpan<
      | { kind: "Group"; groupKind: GroupKindType; items: Form[] }
      | { kind: "Quote"; form: Form }
      | { kind: "Quasiquote"; form: Form }
      | { kind: "Unquote"; form: Form }
      | { kind: "UnquoteSplicing"; form: Form }
      | { kind: "Rest"; form: Form }
    >

const closingDelimiters = new Set<TokenKindType>([
  TokenKind.RParen,
  TokenKind.RBracket,
  TokenKind.RBrace,
])

const shapeBodyStarts = new Set<TokenKindType>([
  TokenKind.Symbol,
  TokenKind.Bool,
  TokenKind.Number,
  TokenKind.String,
  TokenKind.Quote,
  TokenKind.LParen,
  TokenKind.LBracket,
  TokenKind.LBrace,
])

const isAtomToken = (token: Token): token is AtomToken => Object.hasOwn(AtomKind, token.kind)

export function readForms(tokens: readonly Token[]): Form[] {
  let cursor = 0
  const cursorForward = (step = 1) => (cursor += step)

  const peek = (ahead = 0): Token | undefined => {
    const token = tokens[cursor + ahead]
    return token?.kind === TokenKind.EOF ? undefined : token
  }

  const readGroup = (open: Token, groupKind: GroupKindType, close: TokenKindType): Form => {
    const items: Form[] = []
    for (let token = peek(); token !== undefined; token = peek()) {
      if (token.kind === close) {
        cursorForward()
        return {
          kind: "Group",
          groupKind,
          items,
          span: { start: open.span.start, end: token.span.end },
        }
      }
      items.push(readForm(token))
    }

    throw new SyntaxError(`Unclosed ${open.raw} at ${open.span.start}`)
  }

  const readShapeBody = (token: Token): ShapeBody => {
    if (token.kind === TokenKind.Symbol && !isNameSegment(token.raw)) {
      throw new SyntaxError(`Invalid shape name ${token.raw} at ${token.span.start}`)
    }

    const form = readForm(token)
    const next = peek()
    if (
      form.kind === "Group"
      && form.groupKind !== GroupKind.Paren
      && form.items.length === 0
      && next !== undefined
      && form.span.end === next.span.start
      && (shapeBodyStarts.has(next.kind) || next.kind === TokenKind.AnyShape)
    ) {
      const suffix = readShapeBody(next)
      return { form, suffix, span: { start: form.span.start, end: suffix.span.end } }
    }
    return { form, span: form.span }
  }

  const readForm = (token: Token): Form => {
    cursorForward()
    if (isAtomToken(token)) {
      return token
    }

    switch (token.kind) {
      case TokenKind.LParen:
        return readGroup(token, GroupKind.Paren, TokenKind.RParen)
      case TokenKind.LBracket:
        return readGroup(token, GroupKind.Bracket, TokenKind.RBracket)
      case TokenKind.LBrace:
        return readGroup(token, GroupKind.Brace, TokenKind.RBrace)
      case TokenKind.Colon: {
        const next = peek()
        if (
          next === undefined
          || token.span.end !== next.span.start
          || !shapeBodyStarts.has(next.kind)
        ) {
          throw new SyntaxError(`Expected a shape body after : at ${token.span.start}`)
        }
        const body = readShapeBody(next)
        return { ...body, kind: "Shape", span: { start: token.span.start, end: body.span.end } }
      }
      case TokenKind.Quote:
      case TokenKind.Quasiquote:
      case TokenKind.Unquote:
      case TokenKind.UnquoteSplicing:
      case TokenKind.AtSign: {
        const next = peek()
        if (next === undefined || closingDelimiters.has(next.kind)) {
          throw new SyntaxError(`Expected a form after ${token.raw} at ${token.span.start}`)
        }
        const form = readForm(next)
        return {
          kind: token.kind === TokenKind.AtSign ? "Rest" : token.kind,
          form,
          span: { start: token.span.start, end: form.span.end },
        }
      }
      default:
        throw new SyntaxError(`Unexpected token ${token.raw} at ${token.span.start}`)
    }
  }

  const forms: Form[] = []
  for (let token = peek(); token !== undefined; token = peek()) {
    forms.push(readForm(token))
  }
  return forms
}
