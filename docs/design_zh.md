# Shiallo 语法设计

产生式使用双引号标记字面记号，斜杠标记词法正则。`{ X }` 表示重复零次或多次，`[ X ]` 表示可省略，`|` 分隔候选。`Name` 表示裸名，`Expr` 表示值表达式，`Form` 表示 Reader 读取的一项语法结构。紧贴的记号之间不能有空白或注释。

## 1. 词法

### 空白与注释

空格、制表符、回车和换行分隔记号。Lexer 跳过字符串外从 `;` 起到行尾或输入结尾的注释。

### 字面量

- `#t` 和 `#f` 是保留的布尔字面量，分别表示真与假。
- 十进制数字可带前导正负号。整数部分为 `0` 或以非零数字开头的数字串。若带小数点，其后至少有一位数字。
- 字符串由双引号包围。Unicode 字符可直接书写，缺少闭合引号时报词法错误。

#### 字符串转义

| 源码拼写 | 解码后的字符 |
| -------- | ------------ |
| `\"`     | 双引号       |
| `\\`     | 反斜杠       |
| `\n`     | 换行         |
| `\r`     | 回车         |
| `\t`     | 制表符       |

Lexer 校验转义并保留原始拼写和源码位置，遇到未知转义时报错并指向反斜杠。Reader 保留字符串 token，Parser 构造字符串值时解码。

### 普通符号

普通 `Symbol` 仅使用 ASCII 字符。名字段匹配 `[A-Za-z_][A-Za-z0-9_-]*`，相邻的非空名字段以 `.` 或 `/` 分隔。

`!`、`$`、`%`、`&`、`*`、`+`、`-`、`<`、`=`、`>`、`?`、`\`、`^`、`|` 和 `~` 可组成整个符号或连续接在名字末尾，例如 `=>>?>` 和 `value=`。单独的 `/` 也是普通 `Symbol`。

以名字起始字符之外的标点开头、随后接名字的拼写按专用前缀规则解析，无匹配规则时报词法错误。例如 `=value`、`?value` 和 `<value` 均报错。

### 冒号

字符串和注释外的冒号用于 Shape 语法。普通符号后紧贴冒号是词法错误。`::` 必须由分词边界或输入结尾终止，冒号不能作为它的结束边界。

| 源码          | 词法结果                          |
| ------------- | --------------------------------- |
| `x :y`        | 普通符号 `x` 和命名 Shape `:y`    |
| `x:y`、`:x:y` | 冒号紧贴在原子之后，词法错误      |
| `::x`、`:::x` | `::` 缺少合法的结束边界，词法错误 |

## 2. 基础表达式

```ebnf
Call    = "(" Expr { Expr } ")" ;
List    = "[" { Expr } "]" ;
Attrset = "{" { Key Expr } "}" ;
Key     = Name | String ;
```

普通调用先求值被调用表达式，再从左到右求值实参，最后进行[调用绑定](#调用绑定与校验)。特殊形式按各自的规则求值。

列表元素和属性集字段值都从左到右求值。`[]` 构造空列表。属性集使用裸名的拼写或字符串值作为键。在 `{x x "x.y" 2}` 中，第一个 `x` 是字面键，第二个 `x` 读取绑定。

`obj.key` 求值 `obj` 后读取成员 `key`，缺键时报错。成员值可被调用或绑定，例如 `(obj.key x)` 和 `(def f obj.key)`。

名字中的 `.` 只用于成员访问。连续的 `..` 是语法错误，例如 `x..y`。数字 `3.14` 和字符串 `"x..y"` 中的点按各自的字面量规则处理。

## 3. 绑定、函数与分支

### 绑定与形参

```ebnf
Definition         = ValueDefinition | ShapeDefinition | FunctionDefinition ;
ValueDefinition    = "(" "def" Name Expr ")" ;
ShapeDefinition    = "(" "def" ShapeSymbol Shape ")" ;
FunctionDefinition = "(" "def" Name [ FunctionShape ] Params Body ")" ;
Lambda             = "(" "lambda" Params Body ")" ;
Params             = "[" { Name } [ "@" Name ] "]"
                   | "{" { Name } [ "@" Name ] "}" ;
Body               = { Definition | Expr } Expr ;
```

带形参的 `def` 绑定函数值，`lambda` 产生匿名函数值。方括号形参按位置绑定，花括号形参按属性集键绑定。函数式 `def` 的可选签名位于函数名和形参表之间，约束实参与返回值。

同一作用域的同一名称空间内，名字只能声明一次，已有绑定不可重绑定。内层同名声明遮蔽外层绑定。

`def`、`lambda`、`if`、`cond`、`else`、`let` 和 `let?` 是内部语法符号。Parser 在任何作用域的普通定义名、形参名、局部绑定名或余项名位置拒绝这些拼写。

`def` 可作为文件顶层项，或作为函数、`let` 和 `let?` 的 `Body` 项。实参、列表元素、属性值、条件分支和普通值定义的右侧等 `Expr` 位置只接受值表达式。

`Body` 在同一局部作用域按源码顺序执行声明项、求值表达式，只返回最后一个表达式的值。以 `def` 结尾时，Parser 报告缺少结果表达式。

```shiallo
; 合法，调用 f 时返回 1
(def f []
  (def x 1)
  x)
(f)

; 语法错误，body 缺少结果表达式
(lambda []
  (def x 1))

; 语法错误，实参位置要求值表达式
(f (def y 2))
```

```shiallo
(def f :(fn [:number] :number) [x] x)
(def g :(fn {x :number} :number) {x} x)
(g {x 1})
```

### 定义的可见性与初始化

`def` 按源码顺序在当前作用域生效。每条定义先建立一个未初始化的绑定，再求值其右侧，最后用结果完成唯一一次初始化。读取尚未初始化的绑定时报错。

函数按定义点的可见范围解析外层名字。同一作用域的声明从各自的定义位置起可见。互递归需要显式递归绑定组。

`(def f [x] body)` 和 `(def f (lambda [x] body))` 均可捕获正在初始化的 `f` 绑定，以支持自递归。

```shiallo
(def x 10)
(def f []
  (def x x)
  x)
(f)
```

调用 `f` 时，内层 `(def x x)` 的右侧读取尚未初始化的局部 `x`，因此报错。

### 调用绑定与校验

1. **Parser** 检查属性集字面量、形参表和签名的结构，拒绝重复字段键、重复形参名、重复或位置非法的 `@`，以及位置与命名形式混配。
2. **函数定义校验** 在解析后、执行前核对签名和形参表的固定位置参数数量或命名键，以及余项声明。例如 `:(fn [:number] :number)` 要求一个固定位置形参。
3. **调用绑定** 在实参求值后、进入函数体前检查固定实参数量或必需键，并收集余项。缺少固定实参或必需键时报错。多余位置实参或未匹配的键须由对应余项接收。显式签名还校验各实参以及整个余项集合的 Shape。

命名调用须传入恰好一个属性集值，空的命名调用写作 `(f {})`。实参数量或类型错误由调用绑定报告。`@rest` 只收集该属性集里未匹配的键及其值。省略签名时，传参形式、固定参数和余项仍按形参表检查。

### 返回值校验

函数体正常结束后，在交付最终结果前按声明的返回值 Shape 校验。未声明时直接交付。不匹配时报告运行时错误，包含期望 Shape、实际结果、签名位置和调用位置。

函数体自身的错误原样传播，已发生的副作用保留。

### 局部绑定

```ebnf
Let           = "(" "let" "{" { Name Expr } "}" Body ")" ;
LetOption     = "(" "let?" "{" { Name "[" Expr Expr "]" } "}" Body ")" ;
SequentialLet = "(" "#seq" ( Let | LetOption ) ")" ;
```

`let` 和 `let?` 是语法级绑定形式。同一张绑定表禁止重名。各项从左到右在同一个外层作用域求值，取得全部结果后才建立仅在 `Body` 内可见的绑定。

`let` 直接绑定初始值。`let?` 对每项的 `source` 求值一次，要求结果为 Option。`(some value)` 绑定 `value`，`(none)` 才求值并绑定 `fallback`。解包一层，所以 `(some (none))` 绑定内层 `(none)`，并跳过回退。

`#seq` 接收一个完整的 `let` 或 `let?`，展开前检查原绑定表中的重名。各项按源码顺序求值并立即绑定，后续的初始值、`source` 和 `fallback` 均可引用前面的绑定。

```shiallo
(def x 10)
(let {x 1 y x} y)                           ; => 10
(let? {x [(none) 1] y [(none) x]} y)         ; => 10
(#seq (let {x 1 y x} y))                    ; => 1
(#seq (let? {x [(none) 1] y [(none) x]} y))  ; => 1
```

#### 编译前展开

- `let` 展开为 `lambda` 调用，绑定名为形参，初始值表达式为实参。例如 `(let {x 1 y x} y)` 展开为 `((lambda [x y] y) 1 x)`。
- `let?` 用编译器生成的临时绑定保存每个 Option，再用 `if` 选择回退或单层取值。选择结果作为对应形参的实参。
- `#seq` 先展开成嵌套的单条绑定，原 `Body` 的所有声明和表达式按原顺序放在最内层。

```shiallo
(#seq
  (let? {host [(get? config "host") (default-host)]
         port [(lookup-port host) (default-port host)]}
    (print host)
    (connect host port)))
```

下例用 `option-none?` 和 `option-value` 表示 Option 判别和取值。`host-option`、`port-option` 是编译器生成的临时名字，必须避免捕获源码中的名字。

```shiallo
((lambda [host]
   ((lambda [port]
      (print host)
      (connect host port))
    ((lambda [port-option]
       (if (option-none? port-option)
           (default-port host)
           (option-value port-option)))
     (lookup-port host))))
 ((lambda [host-option]
    (if (option-none? host-option)
        (default-host)
        (option-value host-option)))
  (get? config "host")))
```

### 条件表达式

```shiallo
(if test then-expr else-expr)
(cond (test-a expr-a) (test-b expr-b) (else fallback))
```

`if` 和 `cond` 的测试值只接受 `#t` 或 `#f`。其他值触发类型错误。检查 `(none)`、`0` 或 `""` 时须显式产生布尔值。

`if` 求值条件，只求值并返回所选分支。`cond` 按源码顺序测试，只求值并返回第一个条件为 `#t` 的分支。所有条件均为 `#f` 时，求值并返回 `fallback`。Parser 要求恰有一个末尾 `(else fallback)`，缺失、重复或位置错误均报错。

## 4. Shape

### 命名、字面量与通配

```ebnf
ShapeName = /[A-Za-z_][A-Za-z0-9_-]*/ ;
ShapeSymbol = ":" ShapeName ;
```

引导冒号须紧贴 Shape 主体。`:Name` 引用 Shape 名称空间中的绑定。`(def :T :number)` 将 `:T` 绑定为 `:number` 引用的 Shape，定义位置接受 `ShapeSymbol`，右侧接受 Shape 表达式。

`:10`、`:"x"`、`:#t` 和 `:'x` 分别匹配精确的数字、字符串、布尔值和符号值。`::` 匹配任意值。

### 列表和属性集

| 写法                                          | 匹配规则                                                |
| --------------------------------------------- | ------------------------------------------------------- |
| `:[]`、`:[]::`、`:(list)`、`:(list ::)`       | 任意列表，每个元素都匹配 `::`。                         |
| `:{}`、`:{}::`、`:(attrset)`、`:(attrset ::)` | 任意属性集，每个字段值都匹配 `::`。                     |
| `:(list [])`                                  | 只匹配零元素列表。                                      |
| `:(attrset {})`                               | 只匹配零字段属性集。                                    |
| `:[]number`、`:(list :number)`                | 列表每个元素都匹配 `:number`。                          |
| `:{}string`、`:(attrset :string)`             | 属性集每个字段值都匹配 `:string`。                      |
| `:[:number :string]`                          | 列表有两个元素，按顺序分别匹配 `:number` 和 `:string`。 |
| `:{ key :string }`                            | 属性集包含 `key` 字段，其值匹配 `:string`。             |

`list` 和 `attrset` 的省略参数默认是 `::`。单个 Shape 参数约束每个元素或字段值。裸方括号或花括号提供按位置或按键匹配的结构规格。

非空的属性集字段规格要求声明字段存在且符合 Shape，多余字段静默通过并原样保留。例如 `:{x :number}` 匹配 `{x 1 y "a"}`。命名调用的未知键按[调用绑定规则](#调用绑定与校验)处理。

### 紧贴后缀

`:[]` 和 `:{}` 可紧贴后缀，以约束每个元素或字段值。后缀接受裸名、字面量、括号结构、构造器写法和 `::`，空括号后缀还可继续接后缀。

| 写法                 | Reader 结果                              |
| -------------------- | ---------------------------------------- |
| `:[][]number`        | 一个 Shape，描述元素为数字列表的列表。   |
| `:[]{ key :string }` | 一个 Shape，描述元素满足字段规格的列表。 |
| `:[]10`、`:{}"x"`    | 各为一个 Shape，后缀是精确值约束。       |
| `:[]::`、`:{}::`     | 各为一个 Shape，后缀是 `AnyShape`。      |
| `:[] ::`、`:{} ::`   | 各为两个 Form，其边界由空格标出。        |

### 内建构造器及函数 Shape

Shape 名称空间仅含内建构造器，调用写作 `:(constructor ...)`。列表、属性集和函数 Shape 的等价写法归一为同一个 Shape。

```ebnf
FunctionShape = ":" "(" [ "fn" ] ")"
              | ":" "(" [ "fn" ] Signature Shape ")" ;
Signature     = "[" { Shape } [ "@" Shape ] "]"
              | "{" { Name Shape } [ "@" Shape ] "}" ;
```

`:()` 和 `:(fn)` 匹配任意可调用值。方括号签名按位置约束实参，花括号签名按键约束实参，签名后的 Shape 约束返回值。`:(fn [] :number)` 表示零参数并返回数字。`:([:number] :string)` 和 `:({x :number} :number)` 分别是省略 `fn` 的位置与命名签名。

### Option

`(none)` 构造缺失值，`(some value)` 封装一个值。`:(option T)` 匹配 `(none)` 或携带符合 `T` 的值的 `(some value)`。固定 Option 形参仍占一个实参位置，由调用者显式传入 Option 值。

普通库函数 `(get? obj key)` 接收属性集和字符串键。键存在时返回 `(some value)`，否则返回 `(none)`。

```shiallo
(get? {x 10} "x")     ; => (some 10)
(get? {} "x")         ; => (none)
(get? {x (none)} "x") ; => (some (none))
```

## 5. 余项

每张形参表和签名参数表最多有一个末尾 `@`。`@name` 绑定余项，`@Shape` 在固定实参匹配后约束整个余项集合。Reader 将 `@` 和随后的单个 Form 读成 `Rest`。

| 参数形式 | 绑定示例    | 余项值                                          |
| -------- | ----------- | ----------------------------------------------- |
| 位置参数 | `[x @rest]` | 未匹配的位置实参组成列表，没有余项时为 `[]`。   |
| 命名参数 | `{x @rest}` | 未匹配的键及其值组成属性集，没有余项时为 `{}`。 |

`:(fn [:number @:[]number] :number)` 用数字列表 Shape 校验位置余项，`:(fn {x :number @:{}} :number)` 用属性集 Shape 校验命名余项。

## 6. 引用与宏

| 记号     | 规则                                                        |
| -------- | ----------------------------------------------------------- |
| `'form`  | 引用一项 Form，保留符号类别与圆括号、方括号、花括号的区别。 |
| 反引号   | 将随后的单个 Form 作为准引用模板。                          |
| `,expr`  | 在准引用模板中求值 `expr`，插入一项。                       |
| `,@expr` | 在准引用模板的圆括号或方括号序列中求值 `expr`，逐项拼接。   |

`,@` 作为一个紧贴的记号识别。裸 `@` 可以原样保留在准引用模板中。`'x` 引用普通符号，`':x` 引用命名 Shape 的符号，`:'x` 构造匹配普通符号 `x` 的 Shape。

宏符号 `#name` 的名字遵循 `ShapeName` 规则，`#t` 和 `#f` 由布尔字面量占用。`(def #name [params] body)` 定义宏，`(#name args ...)` 传入尚未求值的实参 Form。Parser 在构建最终 AST 前解析展开结果。参见[宏展开规则](../src/macro/guideline.md)。
