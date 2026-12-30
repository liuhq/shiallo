import assert from "node:assert/strict"
import { test } from "node:test"

import { tokenize } from "../src/lexer.ts"
import { readForms } from "../src/parser/reader.ts"

test("reads the rest prefix with exactly one operand", () => {
  const tokens = tokenize("@rest @:Shape tail")

  assert.deepStrictEqual(readForms(tokens), [
    { kind: "Rest", form: tokens[1], span: { start: 0, end: 5 } },
    { kind: "Rest", form: tokens[3], span: { start: 6, end: 13 } },
    tokens[4],
  ])
})

test("preserves nested group structure inside a rest form", () => {
  const tokens = tokenize("@[x {@:Shape}]")

  assert.deepStrictEqual(readForms(tokens), [
    {
      kind: "Rest",
      form: {
        kind: "Group",
        groupKind: "Bracket",
        items: [
          tokens[2],
          {
            kind: "Group",
            groupKind: "Brace",
            items: [{ kind: "Rest", form: tokens[5], span: { start: 5, end: 12 } }],
            span: { start: 4, end: 13 },
          },
        ],
        span: { start: 1, end: 14 },
      },
      span: { start: 0, end: 14 },
    },
  ])
})

test("reads adjacent comma-at as splicing and spaced comma-at as two prefixes", () => {
  const tokens = tokenize(",@rest , @rest")

  assert.deepStrictEqual(readForms(tokens), [
    { kind: "UnquoteSplicing", form: tokens[1], span: { start: 0, end: 6 } },
    {
      kind: "Unquote",
      form: { kind: "Rest", form: tokens[4], span: { start: 9, end: 14 } },
      span: { start: 7, end: 14 },
    },
  ])
})

test("reports a missing rest operand at the rest prefix", () => {
  for (const source of ["  @ ; comment", " [@]", " (@)", " {@}"]) {
    assert.throws(() => readForms(tokenize(source)), {
      name: "SyntaxError",
      message: "Expected a form after @ at 2",
    })
  }
})

test("reads literal shapes and preserves the distinction between quoting and a quoted literal", () => {
  for (const source of [":10", ":#t", ':"a string"']) {
    const tokens = tokenize(source)
    assert.deepStrictEqual(readForms(tokens), [
      { kind: "Shape", form: tokens[1], span: { start: 0, end: source.length } },
    ])
  }

  const tokens = tokenize(":'warn ':warn")
  assert.deepStrictEqual(readForms(tokens), [
    {
      kind: "Shape",
      form: { kind: "Quote", form: tokens[2], span: { start: 1, end: 6 } },
      span: { start: 0, end: 6 },
    },
    { kind: "Quote", form: tokens[4], span: { start: 7, end: 13 } },
  ])
})

test("reads an any-shape atom inside a record shape and in a rest operand", () => {
  const tokens = tokenize(":{ key :: } @::")
  assert.deepStrictEqual(readForms(tokens), [
    {
      kind: "Shape",
      form: {
        kind: "Group",
        groupKind: "Brace",
        items: [tokens[2], { kind: "AnyShape", raw: "::", span: { start: 7, end: 9 } }],
        span: { start: 1, end: 11 },
      },
      span: { start: 0, end: 11 },
    },
    {
      kind: "Rest",
      form: { kind: "AnyShape", raw: "::", span: { start: 13, end: 15 } },
      span: { start: 12, end: 15 },
    },
  ])
})

test("reads an any-shape atom and a following group as separate forms", () => {
  for (const source of ["::[]", ":: []"]) {
    assert.deepStrictEqual(readForms(tokenize(source)), [
      { kind: "AnyShape", raw: "::", span: { start: 0, end: 2 } },
      {
        kind: "Group",
        groupKind: "Bracket",
        items: [],
        span: { start: source.indexOf("["), end: source.length },
      },
    ])
  }
})

test("reads an adjacent any-shape suffix on an empty list or attrset shape", () => {
  for (const [head, groupKind] of [
    [":[]", "Bracket"],
    [":{}", "Brace"],
  ] as const) {
    const form = { kind: "Group", groupKind, items: [], span: { start: 1, end: 3 } }
    assert.deepStrictEqual(readForms(tokenize(`${head}::`)), [
      {
        kind: "Shape",
        form,
        suffix: {
          form: { kind: "AnyShape", raw: "::", span: { start: 3, end: 5 } },
          span: { start: 3, end: 5 },
        },
        span: { start: 0, end: 5 },
      },
    ])

    assert.deepStrictEqual(readForms(tokenize(`${head} ::`)), [
      { kind: "Shape", form, span: { start: 0, end: 3 } },
      { kind: "AnyShape", raw: "::", span: { start: 4, end: 6 } },
    ])
  }
})

test("preserves group delimiters and items in structural and callable shapes", () => {
  const sources = [
    [":{ key :number }", "Brace"],
    [":[ :number :string ]", "Bracket"],
    [":()", "Paren"],
    [":(fn)", "Paren"],
    [":(option :number)", "Paren"],
  ] as const

  for (const [source, groupKind] of sources) {
    const tokens = tokenize(source)
    assert.deepStrictEqual(readForms(tokens), [
      {
        kind: "Shape",
        form: {
          kind: "Group",
          groupKind,
          items: tokens.slice(2, -2),
          span: { start: 1, end: source.length },
        },
        span: { start: 0, end: source.length },
      },
    ])
  }

  const tokens = tokenize(":([:number] :number)")
  assert.deepStrictEqual(readForms(tokens), [
    {
      kind: "Shape",
      form: {
        kind: "Group",
        groupKind: "Paren",
        items: [
          { kind: "Group", groupKind: "Bracket", items: [tokens[3]], span: { start: 2, end: 11 } },
          tokens[5],
        ],
        span: { start: 1, end: 20 },
      },
      span: { start: 0, end: 20 },
    },
  ])
})

test("reads adjacent literal and structural suffixes with their original spans", () => {
  const literals = [
    [":[]10", "Bracket"],
    [':{}"a string"', "Brace"],
  ] as const

  for (const [source, groupKind] of literals) {
    const tokens = tokenize(source)
    assert.deepStrictEqual(readForms(tokens), [
      {
        kind: "Shape",
        form: { kind: "Group", groupKind, items: [], span: { start: 1, end: 3 } },
        suffix: { form: tokens[3], span: { start: 3, end: source.length } },
        span: { start: 0, end: source.length },
      },
    ])
  }

  const tokens = tokenize(":[]{ key :string }")
  assert.deepStrictEqual(readForms(tokens), [
    {
      kind: "Shape",
      form: { kind: "Group", groupKind: "Bracket", items: [], span: { start: 1, end: 3 } },
      suffix: {
        form: {
          kind: "Group",
          groupKind: "Brace",
          items: tokens.slice(4, 6),
          span: { start: 3, end: 18 },
        },
        span: { start: 3, end: 18 },
      },
      span: { start: 0, end: 18 },
    },
  ])
})

test("reads a recursive shape suffix as part of a single rest operand", () => {
  const tokens = tokenize("@:[][]number")
  assert.deepStrictEqual(readForms(tokens), [
    {
      kind: "Rest",
      form: {
        kind: "Shape",
        form: { kind: "Group", groupKind: "Bracket", items: [], span: { start: 2, end: 4 } },
        suffix: {
          form: { kind: "Group", groupKind: "Bracket", items: [], span: { start: 4, end: 6 } },
          suffix: { form: tokens[6], span: { start: 6, end: 12 } },
          span: { start: 4, end: 12 },
        },
        span: { start: 1, end: 12 },
      },
      span: { start: 0, end: 12 },
    },
  ])
})

test("stops reading shape suffixes at whitespace at each level", () => {
  const spaced = tokenize(":[] number")
  assert.deepStrictEqual(readForms(spaced), [
    {
      kind: "Shape",
      form: { kind: "Group", groupKind: "Bracket", items: [], span: { start: 1, end: 3 } },
      span: { start: 0, end: 3 },
    },
    spaced[3],
  ])

  const recursive = tokenize(":[][] number")
  assert.deepStrictEqual(readForms(recursive), [
    {
      kind: "Shape",
      form: { kind: "Group", groupKind: "Bracket", items: [], span: { start: 1, end: 3 } },
      suffix: {
        form: { kind: "Group", groupKind: "Bracket", items: [], span: { start: 3, end: 5 } },
        span: { start: 3, end: 5 },
      },
      span: { start: 0, end: 5 },
    },
    recursive[5],
  ])
})

test("reports an incomplete shape or an invalid shape body", () => {
  for (const source of ["  :", "  : []", " [:]", "  :#trace"]) {
    assert.throws(() => readForms(tokenize(source)), {
      name: "SyntaxError",
      message: "Expected a shape body after : at 2",
    })
  }

  for (const [source, name, start] of [
    [":9name", "9name", 1],
    [":foo.bar", "foo.bar", 1],
    [":[]foo.bar", "foo.bar", 3],
  ] as const) {
    assert.throws(() => readForms(tokenize(source)), {
      name: "SyntaxError",
      message: `Invalid shape name ${name} at ${start}`,
    })
  }
})
