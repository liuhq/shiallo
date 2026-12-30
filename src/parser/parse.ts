import type { AstNode } from "./ast.ts"
import type { Form } from "./reader.ts"

function parseForm(form: Form): AstNode {}

export function parseForms(forms: readonly Form[]): AstNode[] {
  return forms.map(parseForm)
}
