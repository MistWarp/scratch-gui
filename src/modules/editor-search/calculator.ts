const QUESTION = /^(what\s+is|what'?s|how\s+much\s+is|convert|calculate|compute)\s+/i;
const SUM = /^[\d\s+\-*/.()%]+$/;
const TOKEN = /\s*(\d+\.?\d*|\.\d+|[-+*/%()])/y;
const CONVERSION = /^(-?[\d.]+)\s*([a-z\u00b0'"]+)\s+(?:(?:in|to|as)\s+)?([a-z\u00b0'"]+)$/;

const tokenize = (sum: string): string[] | null => {
    const tokens: string[] = [];
    const text = sum.trim();
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < text.length) {
        const match = TOKEN.exec(text);
        if (!match?.[1]) return null;
        tokens.push(match[1]);
    }
    return tokens;
};

const evaluateTokens = (tokens: readonly string[]): number => {
    let position = 0;
    const take = (): string => tokens[position++] ?? '';

    const readValue = (): number => {
        const token = take();
        if (token === '-') return -readValue();
        if (token === '+') return readValue();
        if (token === '(') {
            const inner = readSum();
            return take() === ')' ? inner : NaN;
        }
        return token ? Number(token) : NaN;
    };
    const readProduct = (): number => {
        let value = readValue();
        while (['*', '/', '%'].includes(tokens[position] ?? '')) {
            const operator = take();
            const right = readValue();
            if (operator === '*') value *= right;
            else if (operator === '/') value /= right;
            else value %= right;
        }
        return value;
    };
    const readSum = (): number => {
        let value = readProduct();
        while (['+', '-'].includes(tokens[position] ?? '')) {
            value += take() === '+' ? readProduct() : -readProduct();
        }
        return value;
    };

    const result = readSum();
    return position === tokens.length ? result : NaN;
};

const scaled = (units: Record<string, readonly [number, string]>): Map<string, Unit> => {
    const table = new Map<string, Unit>();
    for (const [symbol, [size, names]] of Object.entries(units)) {
        const unit: Unit = {symbol, toBase: value => value * size, fromBase: value => value / size};
        for (const name of [symbol, ...names.split(' ')]) table.set(name, unit);
    }
    return table;
};

interface Unit {
    readonly symbol: string;
    readonly toBase: (value: number) => number;
    readonly fromBase: (value: number) => number;
}

const celsius: Unit = {symbol: '\u00b0C', toBase: value => value, fromBase: value => value};
const fahrenheit: Unit = {
    symbol: '\u00b0F',
    toBase: value => (value - 32) * 5 / 9,
    fromBase: value => (value * 9 / 5) + 32
};
const kelvin: Unit = {symbol: 'K', toBase: value => value - 273.15, fromBase: value => value + 273.15};

const UNIT_TABLES: readonly Map<string, Unit>[] = [
    scaled({
        mm: [0.001, 'millimeter millimeters millimetre millimetres'],
        cm: [0.01, 'centimeter centimeters centimetre centimetres'],
        m: [1, 'meter meters metre metres'],
        km: [1000, 'kilometer kilometers kilometre kilometres'],
        in: [0.0254, 'inch inches "'],
        ft: [0.3048, 'foot feet \''],
        yd: [0.9144, 'yard yards'],
        mi: [1609.344, 'mile miles']
    }),
    new Map([
        ['c', celsius], ['\u00b0c', celsius], ['celsius', celsius],
        ['f', fahrenheit], ['\u00b0f', fahrenheit], ['fahrenheit', fahrenheit],
        ['k', kelvin], ['kelvin', kelvin]
    ]),
    scaled({
        mg: [0.000001, 'milligram milligrams'],
        g: [0.001, 'gram grams'],
        kg: [1, 'kilogram kilograms kilo kilos'],
        oz: [0.0283495, 'ounce ounces'],
        lb: [0.453592, 'lbs pound pounds'],
        ton: [1000, 'tons tonne tonnes']
    }),
    scaled({
        ms: [0.001, 'millisecond milliseconds'],
        s: [1, 'sec second seconds'],
        min: [60, 'minute minutes'],
        hr: [3600, 'h hour hours'],
        day: [86400, 'd days'],
        week: [604800, 'wk weeks']
    }),
    scaled({
        deg: [1, 'degree degrees \u00b0'],
        rad: [180 / Math.PI, 'radian radians'],
        grad: [0.9, 'gradian gradians']
    })
];

const trimNumber = (value: number): string => String(Number(value.toPrecision(10)));

const convert = (text: string): string | null => {
    const match = CONVERSION.exec(text.toLowerCase());
    const amount = Number(match?.[1]);
    if (!match || Number.isNaN(amount)) return null;
    for (const table of UNIT_TABLES) {
        const from = table.get(match[2] ?? '');
        const to = table.get(match[3] ?? '');
        if (from && to) return `${trimNumber(Number(to.fromBase(from.toBase(amount)).toFixed(4)))} ${to.symbol}`;
    }
    return null;
};

export const calculate = (query: string): string | null => {
    const text = query.trim().replace(QUESTION, '');
    if (!text) return null;
    if (!SUM.test(text)) return convert(text);
    const tokens = tokenize(text);
    if (!tokens || tokens.length < 3) return null;
    const result = evaluateTokens(tokens);
    return Number.isFinite(result) ? trimNumber(result) : null;
};
