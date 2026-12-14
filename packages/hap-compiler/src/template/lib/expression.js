/*
 * Copyright (c) 2021-present, the hapjs-platform Project Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

'use strict'

const parser = require('@babel/parser')
const traverse = require('@babel/traverse').default
const generate = require('@babel/generator').default

// 表达式中允许的关键字
const allowedKeywords =
  'Infinity,undefined,NaN,null,isFinite,isNaN,true,false,' +
  'parseFloat,parseInt,decodeURI,decodeURIComponent,encodeURI,encodeURIComponent,' +
  'Math,Number,Date,Array,Object,Boolean,String,RegExp,Map,Set,JSON,' +
  'this,' + // this
  'require' // 适配 Webpack/Browserify
const allowedKeywordsRE = new RegExp('^(' + allowedKeywords.replace(/,/g, '\\b|') + '\\b)')

// 表达式中不能包含的关键字
const improperKeywords =
  'break,case,class,catch,const,continue,debugger,default,' +
  'delete,do,else,export,extends,finally,for,function,if,' +
  'import,in,instanceof,let,return,super,switch,throw,try,' +
  'var,while,with,yield,enum,await,implements,package,' +
  'protected,static,interface,private,public'
const improperKeywordsRE = new RegExp('^(' + improperKeywords.replace(/,/g, '\\b|') + '\\b)')

const wsRE = /\s/g
const newlineRE = /\n/g
const saveRE =
  /[{,]\s*[\w$_]+\s*:|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*\$\{|\}(?:[^`\\]|\\.)*`|`(?:[^`\\]|\\.)*`)|new |typeof |void /g
const restoreRE = /"(\d+)"/g
const pathTestRE =
  /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\['.*?'\]|\[".*?"\]|\[\d+\]|\[[A-Za-z_$][\w$]*\])*$/
const identRE = /[^\w$.](?:[A-Za-z_$][\w$]*)/g
const literalValueRE = /^(?:true|false|null|undefined|Infinity|NaN)$/

const saveRegRe = /(\/.+\/[gimy]*)/g
const restoreRegRe = /"&&&(\d+)"/g

const saved = []
const savedReg = []

// ---- Babel AST 方案（仅用于含除法的表达式） ----

// Babel AST 中允许的全局标识符（不加 this. 前缀）
var babelAllowedGlobals = new Set([
  'Infinity',
  'undefined',
  'NaN',
  'null',
  'isFinite',
  'isNaN',
  'true',
  'false',
  'parseFloat',
  'parseInt',
  'decodeURI',
  'decodeURIComponent',
  'encodeURI',
  'encodeURIComponent',
  'Math',
  'Number',
  'Date',
  'Array',
  'Object',
  'Boolean',
  'String',
  'RegExp',
  'Map',
  'Set',
  'JSON',
  'this',
  'require'
])

// 不能用作标识符的 JavaScript 保留字
var RESERVED_KEYWORDS =
  /\b(break|case|catch|class|const|continue|debugger|default|do|else|enum|export|extends|finally|for|function|if|import|return|super|switch|throw|try|var|while|with|let|static|yield|await)\b/g

/**
 * 判断标识符是否是非计算属性中的属性名（不需要重写）
 */
function isPropertyKey(path) {
  const parent = path.parent
  if (!parent) return false
  if (
    (parent.type === 'MemberExpression' || parent.type === 'OptionalMemberExpression') &&
    !parent.computed &&
    parent.property === path.node
  ) {
    return true
  }
  if (
    (parent.type === 'ObjectProperty' || parent.type === 'ObjectMethod') &&
    !parent.computed &&
    parent.key === path.node
  ) {
    return true
  }
  return false
}

/**
 * 将表达式中的保留字转义为安全占位符，避免 Babel 解析失败
 */
function escapeReservedKeywords(exp) {
  var replacements = []
  var savedStrings = []
  var processed = exp.replace(/'([^'\\]|\\.)*'|"([^"\\]|\\.)*"|`([^`\\]|\\.)*`/g, function (m) {
    var idx = savedStrings.length
    savedStrings.push(m)
    return '__STRSAVE' + idx + '__'
  })
  processed = processed.replace(RESERVED_KEYWORDS, function (m) {
    var placeholder = '__RK' + replacements.length + '__'
    replacements.push(m)
    return placeholder
  })
  processed = processed.replace(/__STRSAVE(\d+)__/g, function (m, n) {
    return savedStrings[parseInt(n, 10)]
  })
  return { exp: processed, replacements: replacements }
}

/**
 * 将占位符恢复为原始保留字
 */
function restoreReservedKeywords(code, replacements) {
  for (var i = 0; i < replacements.length; i++) {
    code = code.split('__RK' + i + '__').join(replacements[i])
  }
  return code
}

/**
 * 使用 Babel AST 编译表达式，添加 this 前缀
 * 正确处理除法、正则字面量、成员表达式属性名等
 */
function compileGetterBabel(exp) {
  var escaped = escapeReservedKeywords(exp)

  var ast
  try {
    ast = parser.parse('(' + escaped.exp + ')', {
      sourceType: 'module',
      allowReturnOutsideFunction: true
    })
  } catch (e) {
    var err = new Error('表达式解析失败: ' + e.message)
    err.isExpressionError = true
    err.expression = exp
    throw err
  }

  traverse(ast, {
    Identifier: function (path) {
      if (isPropertyKey(path)) return
      var name = path.node.name
      if (babelAllowedGlobals.has(name)) return
      var binding = path.scope.getBinding(name)
      if (binding) return
      path.replaceWith(parser.parseExpression('this.' + name))
    },
    ObjectProperty: function (path) {
      if (path.node.shorthand) {
        var name = path.node.key.name
        if (babelAllowedGlobals.has(name)) return
        var binding = path.scope.getBinding(name)
        if (binding) return
        path.node.shorthand = false
        path.node.value = parser.parseExpression('this.' + name)
      }
    }
  })

  var output = generate(ast, { compact: true })
  var code = output.code
  if (code.charAt(code.length - 1) === ';') {
    code = code.slice(0, -1)
  }
  code = restoreReservedKeywords(code, escaped.replacements)
  return code
}

/**
 * 检测表达式中是否在字符串外包含 / 字符（除法或正则）
 */
function hasSlashOutsideStrings(exp) {
  var stripped = exp.replace(/'([^'\\]|\\.)*'|"([^"\\]|\\.)*"|`([^`\\]|\\.)*`/g, '')
  return stripped.indexOf('/') !== -1
}

/**
 * 检测表达式中是否包含模板字符串插值 ${}
 * 旧正则方案按单个插值切分模板字符串，多个插值时会丢失 this 绑定
 */
function hasTemplateInterpolation(exp) {
  return exp.indexOf('${') !== -1
}

// ---- 旧正则方案 ----

/**
 * 将目标字符串替换为索引
 * @param str
 * @param isString
 * @returns {string}
 */
function save(str, isString) {
  const i = saved.length
  saved[i] = isString
    ? str.replace(newlineRE, '\\n') // 回车转变为'\\n'
    : str
  return '"' + i + '"'
}

/**
 * 将正则表达式替换为索引 &&& + i
 * @param str
 * @returns {string}
 */
function saveReg(str) {
  const i = savedReg.length
  savedReg[i] = str
  // 使用&&&防止被\w匹配到
  return '"' + '&&&' + i + '"'
}

/**
 * 将之前save的数字转换为字符串
 * @param {String} raw
 * @return {String}
 */
function rewrite(raw) {
  const c = raw.charAt(0)
  let path = raw.slice(1)
  if (allowedKeywordsRE.test(path)) {
    return raw
  } else {
    path = path.indexOf('"') > -1 ? path.replace(restoreRE, restore) : path
    return c + 'this.' + path
  }
}

/**
 * 获取save字符串
 * @param str
 * @param i
 * @returns {*}
 */
function restore(str, i) {
  return saved[i]
}

/**
 * 获取saveReg正则表达式字符串
 * @param str
 * @param i
 * @returns {*}
 */
function restoreReg(str, i) {
  return savedReg[i]
}

/**
 * 编译表达式, 添加this前缀（旧正则方案）
 * @param {String} exp
 * @return {Function}
 */
function compileGetter(exp) {
  /* istanbul ignore if */
  if (improperKeywordsRE.test(exp)) {
    console.warn('### App Toolkit ### 不要在表达式中使用保留关键字: ' + exp)
  }
  // 重置状态
  saved.length = 0
  // 处理表达式
  let body = exp.replace(saveRE, save).replace(saveRegRe, saveReg).replace(wsRE, '') // 剔除空格/分隔符
  // 生成新表达式
  body = (' ' + body)
    .replace(identRE, rewrite)
    .replace(restoreRegRe, restoreReg)
    .replace(restoreRE, restore)
  return body.trim()
}

/**
 * 解析表达式
 * @param {String} exp
 * @return {String}
 */
function parseExpression(exp) {
  exp = exp.trim()
  // 处理正则表达式字面量
  const regReg = /^\/.+\/[gimy]*$/
  if (regReg.test(exp)) {
    return exp
  }

  // 表达式在字符串外含 / 时，使用 Babel AST 方案避免除法与正则混淆
  // 含模板字符串插值时同样使用 Babel AST 方案，避免旧正则方案拆分模板字符串出错
  if (hasSlashOutsideStrings(exp) || hasTemplateInterpolation(exp)) {
    return compileGetterBabel(exp)
  }

  const res =
    isSimplePath(exp) && exp.indexOf('[') < 0
      ? 'this.' + exp // 简单表达式, 直接添加this即可
      : compileGetter(exp) // 复杂表达式, 需要遍历处理
  return res
}

/**
 * 检查表达式简单路径
 * @param {String} exp
 * @return {Boolean}
 */
function isSimplePath(exp) {
  return (
    pathTestRE.test(exp) &&
    // true/false/null/undefined/Infinity/NaN
    !literalValueRE.test(exp) &&
    // Math常量
    exp.slice(0, 5) !== 'Math.'
  )
}

module.exports = {
  parseExpression: parseExpression
}
