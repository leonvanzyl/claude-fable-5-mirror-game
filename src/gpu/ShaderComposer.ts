/**
 * WGSL has no #include — modules are composed by concatenating source parts.
 * The composer records per-file line offsets so getCompilationInfo()
 * diagnostics map back to the real file and line (Feature 03 R2).
 */

export interface ShaderPart {
  /** Display name, e.g. 'common.wgsl'. */
  name: string
  code: string
}

export interface ComposedShader {
  label: string
  code: string
  /** One entry per part: first composed line (1-based) and line count. */
  parts: { name: string; startLine: number; lineCount: number }[]
}

export function composeShader(label: string, parts: ShaderPart[]): ComposedShader {
  let code = ''
  let line = 1
  const mapped: ComposedShader['parts'] = []
  for (const part of parts) {
    // Count composed lines this part occupies. A trailing newline does NOT
    // add a line (split('\n').length would over-count by one and shift every
    // later part's diagnostics — F03 review finding).
    const newlines = (part.code.match(/\n/g) ?? []).length
    const lineCount = part.code.endsWith('\n') ? newlines : newlines + 1
    mapped.push({ name: part.name, startLine: line, lineCount })
    code += part.code
    if (!code.endsWith('\n')) code += '\n'
    line += lineCount
  }
  return { label, code, parts: mapped }
}

/** Map a 1-based line in the composed source back to its file + local line. */
export function translateLine(
  composed: ComposedShader,
  line: number,
): { file: string; line: number } {
  for (let i = composed.parts.length - 1; i >= 0; i--) {
    const part = composed.parts[i]
    if (part && line >= part.startLine) {
      return { file: part.name, line: line - part.startLine + 1 }
    }
  }
  return { file: composed.label, line }
}

/**
 * The MANDATORY shader-module factory (REQUIREMENTS §5.8): every module in
 * the project goes through here. Awaits getCompilationInfo(), translates
 * diagnostic line numbers through the composer's offsets, pushes formatted
 * errors into the funnel, and throws — a shader typo becomes a red test with
 * a file:line message instead of a silent black screen.
 */
export async function createShaderModuleChecked(
  device: GPUDevice,
  composed: ComposedShader,
  errors: string[],
): Promise<GPUShaderModule> {
  const module = device.createShaderModule({ label: composed.label, code: composed.code })
  const info = await module.getCompilationInfo()

  const formatted: string[] = []
  let hasError = false
  for (const msg of info.messages) {
    const { file, line } = translateLine(composed, msg.lineNum)
    const text = `[${composed.label}] ${msg.type} at ${file}:${line}:${msg.linePos}: ${msg.message}`
    if (msg.type === 'error') {
      hasError = true
      formatted.push(text)
    } else {
      // Warnings/info are surfaced but never fatal.
      console.warn(text)
    }
  }

  if (hasError) {
    const summary = `shader compilation failed: ${formatted.join(' | ')}`
    errors.push(summary)
    throw new Error(summary)
  }
  return module
}
