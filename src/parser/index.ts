import type { Token } from "../lexer.ts"
import type { AstNode } from "./ast.ts"
import { parseForms } from "./parse.ts"
import { readForms } from "./reader.ts"

export function parser(tokens: readonly Token[]): AstNode[] {
  return parseForms(readForms(tokens))
}
