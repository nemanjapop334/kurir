const winston = require('winston');
const util = require('util');

const belgradeDateFormatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Belgrade',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short'
});

const formatBelgradeTime = date => {
    const parts = belgradeDateFormatter.formatToParts(date)
        .reduce((result, part) => {
            result[part.type] = part.value;
            return result;
        }, {});

    return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}:${parts.second} ${parts.timeZoneName}`;
};

const formatValue = value => {
    if (typeof value === 'string') {
        return /[\s"=]/.test(value) ? JSON.stringify(value) : value;
    }
    if (value === null || typeof value !== 'object') return String(value);
    return util.inspect(value, { depth: 3, colors: false, compact: true, breakLength: Infinity, maxArrayLength: null });
};

const logger = winston.createLogger({
    levels: winston.config.npm.levels,
    level: process.env.LOG_LEVEL || 'http',
    defaultMeta: { service: 'kurir-app' },
    format: winston.format.combine(
        winston.format.timestamp({ format: () => formatBelgradeTime(new Date()) }),
        winston.format.printf(({ timestamp, level, message, ...metadata }) => {
            const details = Object.entries(metadata)
                .map(([key, value]) => `${key}=${formatValue(value)}`)
                .join(' ');
            return `${timestamp} ${level.toUpperCase()} ${message}${details ? ` ${details}` : ''}`;
        })
    ),
    transports: [
        new winston.transports.Console({ stderrLevels: ['error'] })
    ]
});

module.exports = logger;
