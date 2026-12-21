/*
 * Copyright (c) 2021-present, the hapjs-platform Project Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

const { parseExpression } = require('../lib/template/lib/expression')
const transExpr = require('../lib/template/exp')

const scope = {
  a: 6,
  b: 4,
  c: 3,
  d: 2,
  e: 0,
  s: 'a/b/c',
  html: '<b>x</b>',
  nul: null,
  undef: undefined,
  list: [1, 2, 3, 4],
  obj: { v: 8, k: 2 },
  fixed: (v, n) => Number(v).toFixed(n),
  pct: (v) => v * 100 + '%'
}

// 生成模板字符串源码，~ 作为插值起始的 $，避开 no-template-curly-in-string 规则
const tpl = (s) => '`' + s.split('~').join('$') + '`'
const D = '$'

/**
 * 执行模板编译产物，返回渲染结果
 */
const render = (exp) => transExpr('{{' + exp + '}}', true, false, false).call(scope)

/**
 * 渲染一段完整的模板文本
 */
const renderText = (text) => transExpr(text, true, false, false).call(scope)

describe('表达式编译', () => {
  describe('括号', () => {
    const cases = [
      ['(a + b) / (c + d)', 2],
      ['(a + b) * (c + d)', 50],
      ['(a + b) / 2', 5],
      ['((a + b) / (c + d)).toFixed(1)', '2.0'],
      ["(a + b) / (c + d) > 1 ? 'x' : 'y'", 'x'],
      ['(a + b) / (c + d) + (a / b)', 3.5]
    ]

    it('编译产物保留操作数两侧的括号', () => {
      expect(parseExpression('(a + b) / (c + d)')).toBe('(this.a+this.b)/(this.c+this.d)')
    })

    cases.forEach(([exp, expected]) => {
      it(`渲染 ${exp}`, () => {
        expect(render(exp)).toBe(expected)
      })
    })
  })

  describe('除法与正则斜杠', () => {
    it('空格分隔的除法运算符两侧标识符均绑定 this', () => {
      expect(parseExpression('a /b/c')).toBe('this.a/this.b/this.c')
    })

    it('正则字面量内容不被改写', () => {
      expect(parseExpression('/hello world/.test(label)')).toBe('/hello world/.test(this.label)')
    })

    it('正则 flags 不被当作变量改写', () => {
      expect(parseExpression('/foo/u.test(label)')).toBe('/foo/u.test(this.label)')
    })

    it('字符串内的斜杠不触发 AST 方案', () => {
      expect(parseExpression('"a/b" + c')).toBe('"a/b"+this.c')
    })
  })

  describe('除法用法覆盖', () => {
    const cases = [
      // 运算符两侧空白
      ['a / b', 1.5],
      ['a /b', 1.5],
      ['a/ b', 1.5],
      ['a  /  b', 1.5],
      ['a\t/\tb', 1.5],
      ['a/b/c', 0.5],
      ['a / b / c', 0.5],
      ['a /b/c', 0.5],
      ['a/ b/c', 0.5],
      // 与其他运算符组合
      ['a/b*c', 4.5],
      ['a*b/c', 8],
      ['a+b/c', 7.333333333333333],
      ['a/b-c', -1.5],
      ['a%b/c', 0.6666666666666666],
      ['a/b**c', 0.09375],
      ['-a/b', -1.5],
      ['a/-b', -1.5],
      ['a/ -b', -1.5],
      ['a/!b', Infinity],
      ['a/b==c', false],
      ['a/b>c', false],
      ['a/b&&c', 3],
      ['a/b||c', 1.5],
      ['a/b?c:d', 3],
      ['a?b/c:d', 1.3333333333333333],
      ['typeof a/b', NaN],
      // 括号
      ['(a+b)/c', 3.3333333333333335],
      ['a/(b+c)', 0.8571428571428571],
      ['((a+b)/(c+d))', 2],
      ['(a)/(b)', 1.5],
      ['a/(b)/(c)', 0.5],
      ['-(a/b)', -1.5],
      ['(a+b/c)*d', 14.666666666666666],
      ['(a/(b+c))/d', 0.42857142857142855],
      // 成员访问与下标
      ['obj.v/c', 2.6666666666666665],
      ['a/obj.v', 0.75],
      ['obj.k/obj.v', 0.25],
      ['list[0]/c', 0.3333333333333333],
      ['a/list[a-5]', 3],
      ['obj["v"]/c', 2.6666666666666665],
      ['obj?.v/c', 2.6666666666666665],
      ['list?.[0]/c', 0.3333333333333333],
      // 全局对象
      ['Math.floor(a/b)', 1],
      ['Math.max(a/b,c)', 3],
      ['a/Math.pow(b,c)', 0.09375],
      ['Number(a/b)', 1.5],
      ['parseInt(a/b)', 1],
      ['a/parseFloat("2.5")', 2.4],
      ['String(a/b)', '1.5'],
      ['isNaN(a/b)', false],
      ['a/Infinity', 0],
      ['a/NaN', NaN],
      ['a/undefined', NaN]
    ]

    cases.forEach(([exp, expected]) => {
      it(`渲染 ${exp}`, () => {
        expect(render(exp)).toBe(expected)
      })
    })

    it('除以 0 得到 Infinity', () => {
      expect(render('a/e')).toBe(Infinity)
    })

    it('模板字符串中的除法', () => {
      expect(render(tpl('~{a/b}'))).toBe('1.5')
      expect(render(tpl('~{a/b}y'))).toBe('1.5y')
      expect(render(tpl('x~{a/b}y'))).toBe('x1.5y')
      expect(render(tpl('~{Math.floor(a/b)}'))).toBe('1')
    })

    it('与正则字面量混用', () => {
      expect(render('/a/.test(s)/c')).toBe(0.3333333333333333)
      expect(render('(/a/.test(s) ? a : b)/c')).toBe(2)
      expect(render('a/( /b/.test(s) ? b : c)')).toBe(1.5)
      expect(render('(/a/.test(s) && /b/.test(s)) ? a/b : c')).toBe(1.5)
    })

    it('与过滤器混用', () => {
      expect(render('a/b | fixed')).toBe('2')
      expect(render('a / b | pct')).toBe('150%')
      expect(render('a/b | fixed(2)')).toBe('1.50')
      expect(render('a/b|fixed(1)')).toBe('1.5')
    })
  })

  describe('模板字符串插值', () => {
    it('含多个插值时，所有引用均绑定 this', () => {
      expect(parseExpression(tpl('~{a}~{b}'))).toBe(tpl('~{this.a}~{this.b}'))
      expect(render(tpl('~{a}~{b}'))).toBe('64')
    })

    it('以字面量斜杠分隔多个插值时，所有引用均绑定 this', () => {
      expect(parseExpression(tpl('~{a}/~{b}'))).toBe(tpl('~{this.a}/~{this.b}'))
      expect(render(tpl('~{a}/~{b}'))).toBe('6/4')
    })

    it('以字面文本分隔多个插值时，所有引用均绑定 this', () => {
      expect(render(tpl('lit ~{a} lit ~{b}'))).toBe('lit 6 lit 4')
    })

    it('嵌套模板字符串时，所有引用均绑定 this', () => {
      expect(parseExpression(tpl('outer ~{`inner ~{a}`}'))).toBe(tpl('outer ~{`inner ~{this.a}`}'))
      expect(render(tpl('outer ~{`inner ~{a}`}'))).toBe('outer inner 6')
    })

    it('普通字符串中的 ${ 不被当作插值', () => {
      expect(parseExpression(tpl('~{a}'))).toBe(tpl('~{this.a}'))
      expect(parseExpression("'" + D + '{' + "' + a")).toBe("'" + D + '{' + "'+this.a")
      expect(parseExpression('"' + D + '{a}" + b')).toBe('"' + D + '{a}"+this.b')
    })
  })

  describe('插值用法', () => {
    describe('单插值', () => {
      it('渲染各类型的数据', () => {
        expect(render('s')).toBe('a/b/c')
        expect(render('nul')).toBe(null)
        expect(render('undef')).toBe(undefined)
        expect(render('list')).toEqual([1, 2, 3, 4])
        expect(render('obj')).toEqual({ v: 8, k: 2 })
        expect(render('true')).toBe(true)
        expect(render('false')).toBe(false)
        expect(render('123')).toBe(123)
        expect(render('1.5')).toBe(1.5)
      })

      it('忽略表达式两侧的空白', () => {
        expect(renderText('{{ a }}')).toBe(6)
        expect(renderText('{{  a  }}')).toBe(6)
        expect(renderText('{{\ta\n}}')).toBe(6)
      })

      it('单插值时结果保持原类型，不转为字符串', () => {
        expect(typeof render('a')).toBe('number')
        expect(typeof renderText('{{a}} {{b}}')).toBe('string')
      })
    })

    describe('多插值与文本混排', () => {
      it('相邻插值之间做字符串拼接', () => {
        expect(renderText('{{a}}{{b}}')).toBe('64')
        expect(renderText('{{a}}{{b}}{{c}}{{d}}')).toBe('6432')
      })

      it('插值与静态文本混排', () => {
        expect(renderText('x{{a}}y')).toBe('x6y')
        expect(renderText('{{a}} {{b}}')).toBe('6 4')
        expect(renderText('{{a}}-{{b}}')).toBe('6-4')
        expect(renderText('a{{b}}c{{d}}e')).toBe('a4c2e')
      })

      it('保留静态文本中的空白', () => {
        expect(renderText(' prefix {{a}} suffix ')).toBe('prefix 6 suffix')
      })

      it('多余的右花括号作为静态文本保留', () => {
        expect(renderText('{{a}}}}')).toBe('6}}')
        expect(renderText('{{a}} {{')).toBe('6 {{')
        expect(renderText('}}{{a}}')).toBe('}}6')
      })

      it('保留文本中间的空白，仅压缩开头的连续空白', () => {
        expect(renderText('a    {{b}}')).toBe('a    4')
        expect(renderText('{{a}}    b')).toBe('6    b')
        expect(renderText('  {{a}} x')).toBe('6 x')
      })
    })

    describe('三重大括号与单次绑定', () => {
      it('三重大括号按原样输出内容', () => {
        expect(renderText('{{{html}}}')).toBe('<b>x</b>')
        expect(renderText('{{{a}}}')).toBe(6)
      })

      it('以 * 开头表示单次绑定，* 不参与表达式', () => {
        expect(renderText('{{*a}}')).toBe(6)
        expect(renderText('{{* a}}')).toBe(6)
      })

      it('括号数量不匹配时报编译错误', () => {
        expect(() => renderText('{{{{a}}}}')).toThrow()
        expect(() => renderText('{{{a}}{{b}}}')).toThrow()
      })
    })

    describe('空表达式', () => {
      it('{{}} 不含表达式，按纯文本处理', () => {
        expect(typeof transExpr('{{}}', true, false, false)).toBe('string')
        expect(transExpr('{{}}', true, false, false)).toBe('{{}}')
      })

      it('{{ }} 是空表达式，渲染为 undefined', () => {
        expect(renderText('{{ }}')).toBe(undefined)
      })
    })

    describe('纯文本', () => {
      it('不含插值的文本原样返回，不生成函数', () => {
        expect(transExpr('plain text', true, false, false)).toBe('plain text')
        expect(transExpr('{a}', true, false, false)).toBe('{a}')
        expect(transExpr('a { b } c', true, false, false)).toBe('a { b } c')
      })
    })

    describe('过滤器', () => {
      it('单个过滤器', () => {
        expect(renderText('{{a | fixed}}')).toBe('6')
        expect(renderText('{{a | fixed(2)}}')).toBe('6.00')
      })

      it('过滤器链式调用', () => {
        expect(renderText('{{ a | fixed(1) | pct }}')).toBe('600%')
      })

      it('过滤器与静态文本混排', () => {
        expect(renderText('x{{a|fixed}}y')).toBe('x6y')
      })
    })

    describe('编译模式', () => {
      it('默认模式 toFunc 为 true 时返回可执行的函数', () => {
        expect(typeof transExpr('{{a}}', true, false, false)).toBe('function')
      })

      it('默认模式 toFunc 为 false 时返回表达式源码', () => {
        expect(transExpr('{{a}}', false, false, false)).toBe('this.a')
        expect(transExpr('x{{a}}y', false, false, false)).toBe("'' + 'x' + (this.a) + 'y'")
      })

      it('新卡模式返回函数源码字符串，不做 eval', () => {
        expect(transExpr('{{a}}', true, false, true)).toBe('function () {return this.a}')
        expect(transExpr('x{{a}}y', true, false, true)).toBe(
          "function () {return '' + 'x' + (this.a) + 'y'}"
        )
      })

      it('lite 卡模式下模板原样返回，不做编译', () => {
        expect(transExpr('{{a}}', true, true, false)).toBe('{{a}}')
        expect(transExpr('x{{a}}y', true, true, false)).toBe('x{{a}}y')
      })
    })
  })
})
