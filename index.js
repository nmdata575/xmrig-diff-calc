const DifficultyAdjuster = require('./src/DifficultyAdjuster');
const Logger = require('./src/Logger');

async function main() {
  const logger = new Logger();
  const adjuster = new DifficultyAdjuster();

  logger.info('🚀 Starting Zephyr Difficulty Adjuster...');
  
  try {
    // Initial check
    await adjuster.checkAndAdjust();
    
    // Set interval for every 60 seconds (60000 ms)
    setInterval(async () => {
      try {
        await adjuster.checkAndAdjust();
      } catch (error) {
        logger.error(`Scheduled check failed: ${error.message}`);
      }
    }, 300000); // 30 seconds

    logger.success('✅ Adjuster running. Checking every 300 seconds...');
  } catch (error) {
    logger.error(`Fatal error: ${error.message}`);
    process.exit(1);
  }
}

main();
