import { readFile } from "node:fs/promises"

async function main(args: string[]): Promise<number> {
  const [file] = args

  if (args.length !== 1 || !file) {
    console.error("Usage: node src/cli.ts -- <file>")
    return 2
  }

  try {
    const source = await readFile(file, "utf8")
    console.dir({ file, source })
    return 0
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`${file}: ${message}`)
    return 1
  }
}

process.exitCode = await main(process.argv.slice(2))
