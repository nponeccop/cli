module.exports = t => {
  return t.testdir({
    'package.json': JSON.stringify({
      name: 'my-app',
      version: '1.0.0',
      dependencies: { outer: '*' },
    }),
  })
}
