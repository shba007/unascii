import { defineBuildConfig } from 'unbuild'

export default defineBuildConfig({
  entries: ['src/index', 'src/browser', 'src/cli'],
  declaration: true,
  clean: true,
  rollup: {
    emitCJS: true,
  },
})