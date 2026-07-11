export interface CodeExecutor<Capabilities> {
  run: (code: string, capabilities: Capabilities) => Promise<unknown>
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function assertAsyncArrowFunction(code: string): void {
  const trimmedCode = code.trim()
  if (!trimmedCode.startsWith('async') || !trimmedCode.includes('=>')) {
    throw new Error('Code must be an async arrow function, for example: async () => []')
  }
}

/**
 * Trusted development shortcut. `new Function` is deliberately kept behind
 * the executor interface so Part 5 can replace this implementation without
 * changing the MCP tool contract or the Drive facade.
 */
export const localExecutor: CodeExecutor<Record<string, unknown>> = {
  async run(code, capabilities) {
    assertAsyncArrowFunction(code)

    let generatedFunction: unknown
    try {
      generatedFunction = new Function(
        ...Object.keys(capabilities),
        `"use strict"; return (${code.trim()});`
      )(...Object.values(capabilities))
    } catch (error) {
      throw new Error(`Could not compile code: ${errorMessage(error)}`)
    }

    if (typeof generatedFunction !== 'function') {
      throw new Error('Code must evaluate to a function')
    }

    try {
      return await (generatedFunction as () => unknown)()
    } catch (error) {
      throw new Error(`Generated code failed: ${errorMessage(error)}`)
    }
  }
}