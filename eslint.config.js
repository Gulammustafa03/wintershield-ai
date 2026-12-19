import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import ts from 'typescript-eslint'

export default defineConfig(
  globalIgnores(['**/dist/', '**/dist-demo/', '.aws-sam/', '.local/', 'coverage/']),
  js.configs.recommended,
  ts.configs.recommended,
)
