import z from '../dsh-model-tpm-limit/node_modules/@deepseek-ai/schemastery/lib/index.mjs'
import { Config } from '../dsh-model-tpm-limit/index.js'

// Verbatim replica of dsh-settings' volatileForm (not exported from the package).
function plainSchema(schema) { const copy = z(schema); delete copy.meta.volatile; return copy }
function volatileForm(schema) {
  if (schema.meta.volatile) return plainSchema(schema)
  if (schema.type === 'object') {
    const dict = Object.fromEntries(Object.entries(schema.dict ?? {}).flatMap(([key, child]) => {
      const field = volatileForm(child)
      return field === undefined ? [] : [[key, field]]
    }))
    return Object.keys(dict).length === 0 ? undefined : z.object(dict)
  }
}

const form = volatileForm(Config)
console.log('served form:', form === undefined ? 'NO' : 'YES')
if (form !== undefined) {
  const json = form.toJSON()
  console.log('fields:', Object.keys(json.dict ?? {}).join(', '))
  const resolved = form({ defaultLimit: { tpm: 900, rpm: 10 }, includeCacheRead: true, rules: [{ provider: 'p', model: 'm*', tpm: 5 }] })
  console.log('sample value keys:', Object.keys(resolved).join(', '))
  console.log('unwrapped defaultLimit:', JSON.stringify(resolved.defaultLimit))
  console.log('unwrapped rules:', JSON.stringify(resolved.rules))
}
