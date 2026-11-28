// Home-screen tile registry.
//
// Extracted from App.jsx (issue #189). This file is intentionally PURE DATA:
// every entry is { key, name, subtitle, color } and nothing here imports or
// references a React component. That is what makes it safe to edit without
// touching the App.jsx monolith.
//
// modeMap deliberately does NOT live here -- its values are components defined
// inline throughout App.jsx, so extracting it needs component extraction first.
// See #199.

export const TILES = [
    // ── Class 1: First steps in number ───────────────────────────────────────
    { key: 'addition', name: 'Addition', subtitle: '20-question addition practice', color: 'blue', category: 'number-foundations' },
    { key: 'comic-addition', name: 'Comic Addition', subtitle: 'Story-based addition adventure', color: 'orange', category: 'number-foundations' },
    { key: 'column-addition', name: 'Column Addition', subtitle: 'Vertical addition with carrying', color: 'blue', category: 'number-foundations', foldInto: 'basicarith' },
    { key: 'column-subtraction', name: 'Column Subtraction', subtitle: 'Vertical subtraction with borrowing', color: 'blue', category: 'number-foundations', foldInto: 'basicarith' },
    // ── Class 2: Multiplication & division ───────────────────────────────────
    { key: 'multiply', name: 'Multiplication', subtitle: 'Practice any times table (2–19)', color: 'purple', category: 'number-foundations' },
    { key: 'column-multiplication', name: 'Column Multiplication', subtitle: 'Vertical multiplication with carrying', color: 'blue', category: 'number-foundations', foldInto: 'basicarith' },
    { key: 'column-division', name: 'Column Division', subtitle: 'Vertical division with long division', color: 'blue', category: 'number-foundations', foldInto: 'basicarith' },
    { key: 'basicarith', name: 'Arithmetic', subtitle: '+, −, ×, ÷ with positive & negative', color: 'purple', category: 'number-foundations' },
    { key: 'rounding', name: 'Rounding', subtitle: 'D.P., sig. figs, estimation', color: 'blue', category: 'number-foundations' },
    // ── Class 3: Fractions, decimals & number theory ─────────────────────────
    { key: 'fractionadd', name: 'Fractions', subtitle: 'Add, subtract, multiply & divide', color: 'green', category: 'number-foundations' },
    { key: 'decimals', name: 'Decimals', subtitle: 'Add, subtract, multiply, divide', color: 'blue', category: 'number-foundations' },
    { key: 'sequences', name: 'Sequences', subtitle: 'Arithmetic & geometric sequences', color: 'purple', category: 'algebra' },
    { key: 'primefactor', name: 'Prime Factors', subtitle: 'Break a number into primes', color: 'green', category: 'number-foundations' },
    { key: 'hcflcm', name: 'HCF & LCM', subtitle: 'Highest common factor & LCM', color: 'blue', category: 'number-foundations' },
    { key: 'squaring', name: 'Squaring', subtitle: 'Square numbers using (a+b)²', color: 'purple', category: 'number-foundations' },
    { key: 'bases', name: 'Number Bases', subtitle: 'Binary, decimal, hexadecimal', color: 'green', category: 'number-foundations' },
    // ── Geometry ─────────────────────────────────────────────────────────────
    { key: 'angles', name: 'Angles', subtitle: 'Lines, points, parallel lines', color: 'green', category: 'shape-space' },
    { key: 'triangles', name: 'Triangles', subtitle: 'Angle sum, isosceles, exterior', color: 'blue', category: 'shape-space' },
    { key: 'polygons', name: 'Polygons', subtitle: 'Interior & exterior angles', color: 'purple', category: 'shape-space' },
    { key: 'mensur', name: 'Mensuration', subtitle: 'Area, volume, surface area', color: 'green', category: 'shape-space' },
    { key: 'mensuration-lab', name: 'Mensuration Lab', subtitle: 'Area, perimeter & volume through animated shapes', color: 'green', category: 'shape-space' },
    // ── Applied / Everyday maths ─────────────────────────────────────────────
    { key: 'profitloss', name: 'Profit & Loss', subtitle: 'Cost price, discounts, markup', color: 'purple', category: 'everyday-maths' },
    { key: 'sdt', name: 'Speed, Distance, Time', subtitle: 'Rate problems & conversions', color: 'blue', category: 'everyday-maths' },
    { key: 'gk', name: 'GK', subtitle: 'General knowledge questions', color: 'purple', category: 'everyday-maths' },
]

// Hamburger-only entries (#190). Data only -- composition stays in App.jsx.
export const FEATURED_TILES = [
    { key: 'randommix', name: 'Random Mix', subtitle: 'Adaptive cross-topic quiz', color: 'featured' },
    { key: 'custom', name: 'Custom Lesson', subtitle: 'Build your own mixed quiz', color: 'featured' },
    { key: 'gym', name: 'Gym', subtitle: 'Adaptive workout across all 7 gym puzzles', color: 'featured' },
    { key: 'treasurehunt', name: 'Treasure Hunt', subtitle: 'Solve & seek on a treasure grid', color: 'featured' },
    { key: 'contrastlist', name: 'Contrast Challenge', subtitle: 'Distinguish similar concepts', color: 'featured' },
    { key: 'vachana', name: 'Vachana', subtitle: 'Mathematical Literacy Lab', color: 'featured' },
]

// Hamburger pin for Visual Learning Universe (#191); also on home grid (#216).
export const MATH_LAB_ENTRY = { key: 'math-lab', name: 'Visual Learning Universe', subtitle: 'Visual, Mensuration & Addition labs', color: 'orange' }

// Hamburger pin for GeoCraft (#191); also on home grid (#215).
export const GEOCRAFT_ENTRY = { key: 'geocraft', name: 'GeoCraft', subtitle: 'Interactive Geometry Lab', color: 'featured' }

export default TILES
