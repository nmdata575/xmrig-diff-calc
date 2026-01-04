class Logger {
  constructor() {
    this.timestamp = () => new Date().toLocaleTimeString();
  }

  info(message) {
    console.log(`[${this.timestamp()}] ℹ️  ${message}`);
  }

  success(message) {
    console.log(`[${this.timestamp()}] ✅ ${message}`);
  }

  warn(message) {
    console.log(`[${this.timestamp()}] ⚠️  ${message}`);
  }

  error(message) {
    console.error(`[${this.timestamp()}] ❌ ${message}`);
  }

  debug(message) {
    if (process.env.DEBUG === 'true') {
      console.log(`[${this.timestamp()}] 🐛 ${message}`);
    }
  }
}

module.exports = Logger;
