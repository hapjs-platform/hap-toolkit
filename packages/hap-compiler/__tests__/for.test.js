/*
 * Copyright (c) 2021-present, the hapjs-platform Project Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

const validator = require('../lib/template/validator').default

describe('for 指令循环变量', () => {
  const cases = [
    ['{{(item) in arr}}', undefined, 'item'],
    ['( item ) in arr', undefined, 'item'],
    ['{{item in arr}}', undefined, 'item'],
    ['{{(index, item) in arr}}', 'index', 'item']
  ]

  cases.forEach(([expression, key, value]) => {
    it(expression, () => {
      const output = { result: {}, log: [] }
      validator.checkFor(expression, output, {}, {})
      const { repeat } = output.result
      expect(repeat.key).toBe(key)
      expect(repeat.value).toBe(value)
      expect(repeat.exp.call({ arr: [1, 2] })).toEqual([1, 2])
    })
  })
})
