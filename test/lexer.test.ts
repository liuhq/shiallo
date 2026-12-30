import assert from "node:assert/strict"
import { test } from "node:test"

import { tokenize, type Token } from "../src/lexer.ts"

type ExpectedToken = readonly [kind: Token["kind"], raw: string]

function assertTokens(source: string, expected: readonly ExpectedToken[]): Token[] {
  const tokens = tokenize(source)
  assert.deepStrictEqual(
    tokens.map(({ kind, raw }) => [kind, raw]),
    [...expected, ["EOF", ""]],
  )
  assert.deepStrictEqual(tokens.at(-1)?.span, { start: source.length, end: source.length })

  let previousEnd = 0
  for (const { raw, span } of tokens.slice(0, -1)) {
    assert.ok(span.start >= previousEnd)
    assert.ok(span.end > span.start)
    assert.strictEqual(source.slice(span.start, span.end), raw)
    previousEnd = span.end
  }

  return tokens
}

test("reports half-open token spans after whitespace and before a trailing comment", () => {
  const source = ' \t(foo "arg") ; note\r\n'
  const tokens = assertTokens(source, [
    ["LParen", "("],
    ["Symbol", "foo"],
    ["String", '"arg"'],
    ["RParen", ")"],
  ])

  assert.deepStrictEqual(
    tokens.map(({ span }) => span),
    [
      { start: 2, end: 3 },
      { start: 3, end: 6 },
      { start: 7, end: 12 },
      { start: 12, end: 13 },
      { start: 22, end: 22 },
    ],
  )
})

test("recognizes adjacent brackets and reader prefixes, including comma-at", () => {
  assertTokens("()[]{}'`,,@value", [
    ["LParen", "("],
    ["RParen", ")"],
    ["LBracket", "["],
    ["RBracket", "]"],
    ["LBrace", "{"],
    ["RBrace", "}"],
    ["Quote", "'"],
    ["Quasiquote", "`"],
    ["Unquote", ","],
    ["UnquoteSplicing", ",@"],
    ["Symbol", "value"],
  ])
})

test("tokenizes the rest prefix and distinguishes it from comma-at", () => {
  assertTokens("[x@rest @:Shape ,@rest , @rest]", [
    ["LBracket", "["],
    ["Symbol", "x"],
    ["AtSign", "@"],
    ["Symbol", "rest"],
    ["AtSign", "@"],
    ["ShapeSymbol", ":Shape"],
    ["UnquoteSplicing", ",@"],
    ["Symbol", "rest"],
    ["Unquote", ","],
    ["AtSign", "@"],
    ["Symbol", "rest"],
    ["RBracket", "]"],
  ])
})

test("distinguishes numbers from complete symbols", () => {
  assertTokens("0 -17 +3.25 os.fs/read-text / 42name + -", [
    ["Number", "0"],
    ["Number", "-17"],
    ["Number", "+3.25"],
    ["Symbol", "os.fs/read-text"],
    ["Symbol", "/"],
    ["Symbol", "42name"],
    ["Symbol", "+"],
    ["Symbol", "-"],
  ])
})

test("distinguishes booleans, shape symbols, quoted symbols, and macro symbols", () => {
  assertTokens("#t #f #trace #pretty :int :_name ':json-shape ':int 'int #task-1", [
    ["Bool", "#t"],
    ["Bool", "#f"],
    ["MacroSymbol", "#trace"],
    ["MacroSymbol", "#pretty"],
    ["ShapeSymbol", ":int"],
    ["ShapeSymbol", ":_name"],
    ["Quote", "'"],
    ["ShapeSymbol", ":json-shape"],
    ["Quote", "'"],
    ["ShapeSymbol", ":int"],
    ["Quote", "'"],
    ["Symbol", "int"],
    ["MacroSymbol", "#task-1"],
  ])
})

test("distinguishes the shape prefix from named shapes and preserves colons in strings", () => {
  assertTokens(`:number :10 :#t :"a:string" :'warn :[] :{} :()`, [
    ["ShapeSymbol", ":number"],
    ["Colon", ":"],
    ["Number", "10"],
    ["Colon", ":"],
    ["Bool", "#t"],
    ["Colon", ":"],
    ["String", '"a:string"'],
    ["Colon", ":"],
    ["Quote", "'"],
    ["Symbol", "warn"],
    ["Colon", ":"],
    ["LBracket", "["],
    ["RBracket", "]"],
    ["Colon", ":"],
    ["LBrace", "{"],
    ["RBrace", "}"],
    ["Colon", ":"],
    ["LParen", "("],
    ["RParen", ")"],
  ])
})

test("recognizes an any-shape atom at whitespace, delimiters, comments, and EOF", () => {
  assertTokens(":: (::) ::[] ::; comment\r\n::", [
    ["AnyShape", "::"],
    ["LParen", "("],
    ["AnyShape", "::"],
    ["RParen", ")"],
    ["AnyShape", "::"],
    ["LBracket", "["],
    ["RBracket", "]"],
    ["AnyShape", "::"],
    ["AnyShape", "::"],
  ])
})

test("rejects a colon attached to a symbol or named shape", () => {
  for (const [source, offset] of [
    ["foo:bar", 3],
    [":foo:bar", 4],
  ] as const) {
    assert.throws(() => tokenize(source), {
      name: "SyntaxError",
      message: `Expected a delimiter before : at ${offset}`,
    })
  }
  assertTokens("foo :bar :foo :bar", [
    ["Symbol", "foo"],
    ["ShapeSymbol", ":bar"],
    ["ShapeSymbol", ":foo"],
    ["ShapeSymbol", ":bar"],
  ])
})

test("requires a boundary other than another colon after the any-shape atom", () => {
  for (const source of ["::Person", ":::Person", ":::"]) {
    assert.throws(() => tokenize(source), {
      name: "SyntaxError",
      message: "Expected a delimiter after :: at 2",
    })
  }
})

test("preserves string spelling across escapes, delimiters, and adjacent tokens", () => {
  const escapedQuote = String.raw`"\";()"`
  const escapedBackslash = String.raw`"\\"`
  const unicode = '"文🤣"'
  const source = '""' + escapedQuote + escapedBackslash + unicode + "foo"

  assertTokens(source, [
    ["String", '""'],
    ["String", escapedQuote],
    ["String", escapedBackslash],
    ["String", unicode],
    ["Symbol", "foo"],
  ])
})

test("skips consecutive comments across line endings and a comment at EOF", () => {
  assertTokens("a; first\r; second\r\n\tb; last", [
    ["Symbol", "a"],
    ["Symbol", "b"],
  ])
})

test("tokenizes a multiline script with nested calls and an inline comment", () => {
  const source = String.raw`
(let ((path "/data/content.txt")) ; Report to print.
  (print (fs/read-text path)))
(print "done")
`

  assertTokens(source, [
    ["LParen", "("],
    ["Symbol", "let"],
    ["LParen", "("],
    ["LParen", "("],
    ["Symbol", "path"],
    ["String", String.raw`"/data/content.txt"`],
    ["RParen", ")"],
    ["RParen", ")"],
    ["LParen", "("],
    ["Symbol", "print"],
    ["LParen", "("],
    ["Symbol", "fs/read-text"],
    ["Symbol", "path"],
    ["RParen", ")"],
    ["RParen", ")"],
    ["RParen", ")"],
    ["LParen", "("],
    ["Symbol", "print"],
    ["String", '"done"'],
    ["RParen", ")"],
  ])
})

test("emits only EOF when the source is empty or contains only trivia", () => {
  for (const source of ["", " \t\r\n", "; comment", " \t; first\r\n \t; second\n"]) {
    assertTokens(source, [])
  }
})

test("keeps consecutive calls independent", () => {
  const first = assertTokens("(foo)", [
    ["LParen", "("],
    ["Symbol", "foo"],
    ["RParen", ")"],
  ])
  const second = assertTokens("x", [["Symbol", "x"]])

  assert.notStrictEqual(first, second)
  assert.deepStrictEqual(
    first.map(({ raw }) => raw),
    ["(", "foo", ")", ""],
  )
})

test("tokenizes the colon separately when the complete operand is not a shape name", () => {
  assertTokens(":9name :foo.bar :#trace", [
    ["Colon", ":"],
    ["Symbol", "9name"],
    ["Colon", ":"],
    ["Symbol", "foo.bar"],
    ["Colon", ":"],
    ["MacroSymbol", "#trace"],
  ])
})

test("rejects incomplete or invalid macro names", () => {
  for (const source of ["#", "#9name", "#name.part"]) {
    assert.throws(() => tokenize(source), {
      name: "SyntaxError",
      message: "Invalid prefixed name: " + source,
    })
  }
})

test("reports the opening offset for unterminated strings and dangling escapes", () => {
  for (const source of ['  "unfinished', '  "unfinished\\']) {
    assert.throws(() => tokenize(source), {
      name: "SyntaxError",
      message: "Unclosed string, starting at 2",
    })
  }
})
