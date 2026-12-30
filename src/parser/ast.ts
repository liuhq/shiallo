import type { WithSpan } from "../lexer.ts"
import type { Form } from "./reader.ts"

export const AstNodeKind = {
  Bool: "Bool",
  Number: "Number",
  String: "String",

  Symbol: "Symbol",
  ShapeSymbol: "ShapeSymbol",

  List: "List",
  AttrSet: "AttrSet",

  Call: "Call",
  Def: "Def",
  Lambda: "Lambda",
  Sequence: "Sequence",
  If: "If",
  Cond: "Cond",

  Quote: "Quote",
  Quasiquote: "Quasiquote",
} as const

type AttrSetEntry = WithSpan<{
  key: string
  value: AstNode
}>

type LambdaParams =
  | { mode: "positional"; params: string[] }
  | { mode: "named"; params: { name: string; defaultValue?: AstNode }[] }

type CondBranch = {
  condition: AstNode
  body: AstNode
}

type BoolAstNode = {
  kind: typeof AstNodeKind.Bool
  data: { value: boolean }
}

type NumberAstNode = {
  kind: typeof AstNodeKind.Number
  data: { value: number; raw: string }
}

type StringAstNode = {
  kind: typeof AstNodeKind.String
  data: { value: string }
}

type SymbolAstNode = {
  kind: typeof AstNodeKind.Symbol
  data: { name: string }
}

type ShapeSymbolAstNode = {
  kind: typeof AstNodeKind.ShapeSymbol
  data: { name: string }
}

type ListAstNode = {
  kind: typeof AstNodeKind.List
  data: { items: AstNode[] }
}

type AttrSetAstNode = {
  kind: typeof AstNodeKind.AttrSet
  data: { items: AttrSetEntry[] }
}

type CallAstNode = {
  kind: typeof AstNodeKind.Call
  data: { callee: AstNode; args: AstNode[] }
}

type DefAstNode = {
  kind: typeof AstNodeKind.Def
  data: { name: string; value: AstNode }
}

type LambdaAstNode = {
  kind: typeof AstNodeKind.Lambda
  data: { params: LambdaParams; body: AstNode }
}

type SequenceAstNode = {
  kind: typeof AstNodeKind.Sequence
  data: { expressions: [AstNode, AstNode, ...AstNode[]] }
}

type IfAstNode = {
  kind: typeof AstNodeKind.If
  data: { condition: AstNode; consequent: AstNode; alternative: AstNode }
}

type CondAstNode = {
  kind: typeof AstNodeKind.Cond
  data: { branches: CondBranch[]; fallback: AstNode }
}

type QuoteAstNode = {
  kind: typeof AstNodeKind.Quote
  data: { form: Form }
}

type QuasiquoteAstNode = {
  kind: typeof AstNodeKind.Quasiquote
  data: { form: Form }
}

export type AstNode = WithSpan<
  | BoolAstNode
  | NumberAstNode
  | StringAstNode
  | SymbolAstNode
  | ShapeSymbolAstNode
  | ListAstNode
  | AttrSetAstNode
  | CallAstNode
  | DefAstNode
  | LambdaAstNode
  | SequenceAstNode
  | IfAstNode
  | CondAstNode
  | QuoteAstNode
  | QuasiquoteAstNode
>
