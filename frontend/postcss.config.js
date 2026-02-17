export default {
    plugins: {
        '@tailwindcss/postcss': {},
        '@csstools/postcss-oklab-function': { preserve: false },
        '@csstools/postcss-color-mix-function': { preserve: false },
        'postcss-preset-env': {
            stage: 2,
            minimumVendorImplementations: 0,
            features: {
                'oklab-function': false,     // Already handled above
                'color-mix': false,          // Already handled above
                'custom-properties': false,  // Don't break CSS vars
                'nesting-rules': false,      // Already handled by Tailwind
            },
            browsers: 'Chrome >= 61',
        },
        autoprefixer: {},
    },
}
