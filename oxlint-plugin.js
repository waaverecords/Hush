// @ts-check

/** @type {import('@oxlint/plugins').Rule} */
const jsxProps = {
    meta: {
        type: 'layout',
        fixable: 'whitespace',
        schema: []
    },
    create: context => ({
        JSXOpeningElement(node) {
            const { attributes, name, typeArguments, selfClosing, range } = node, text = context.sourceCode.text;
            if (!attributes.length) return;
            const indent = text.slice(text.lastIndexOf('\n', range[0]) + 1).split(/[^ \t]/)[0], eol = text.includes('\r\n') ? '\r\n' : '\n';
            const many = attributes.length > 1, before = many ? `${eol}${indent}    ` : ' ', last = many ? eol + indent : selfClosing ? ' ' : '';
            const starts = [...attributes.map(({ range }) => range[0]), range[1] - (selfClosing ? 2 : 1)];
            const wrong = [typeArguments ?? name, ...attributes]
                .map(({ range }, index) => ({ start: range[1], end: starts[index], want: index < attributes.length ? before : last }))
                .filter(({ start, end, want }) => text.slice(start, end) !== want);
            if (wrong.length) context.report({
                node,
                message: many ? 'Put each prop, and the closing bracket, on its own line.' : 'Keep a single prop on the same line as its tag.',
                fix: fixer => wrong.some(({ start, end }) => text.slice(start, end).trim()) ? null : wrong.map(({ start, end, want }) => fixer.replaceTextRange([start, end], want))
            });
        }
    })
};

/** @type {import('@oxlint/plugins').Plugin} */
export default {
    meta: {
        name: 'hush'
    },
    rules: {
        'jsx-props': jsxProps,
    },
};