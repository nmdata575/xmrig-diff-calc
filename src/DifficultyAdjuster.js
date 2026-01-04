const Logger = require('./Logger');
const ConfigManager = require('./ConfigManager');
const DifficultyCalculator = require('./DifficultyCalculator');
const DifficultyFetcher = require('./DifficultyFetcher');

class DifficultyAdjuster {
  constructor() {
    this.logger = new Logger();
    this.configManager = new ConfigManager();
    this.calculator = new DifficultyCalculator();
    this.fetcher = new DifficultyFetcher();
  }

  /**
   * Fetch current network difficulty (using web scraping)
   */
  async fetchNetworkDifficulty() {
    try {
      const difficulty = await this.fetcher.fetchDifficulty();
      
      if (!difficulty || difficulty <= 0) {
        throw new Error('Invalid difficulty value received');
      }

      this.logger.info(`📊 Network Difficulty: ${this.formatDifficulty(difficulty)}`);
      return difficulty;
    } catch (error) {
      throw new Error(`Failed to fetch Zephyr difficulty: ${error.message}`);
    }
  }

  /**
   * Check current XMRig config and worker difficulty
   */
  async getCurrentWorkerDifficulty() {
    try {
      const difficulty = await this.configManager.getCurrentDifficulty();
      
      if (difficulty === null || difficulty === undefined) {
        this.logger.warn('⚠️  No worker difficulty found in config');
        return null;
      }

      this.logger.info(`🔧 Current Worker Difficulty: ${difficulty}`);
      return difficulty;
    } catch (error) {
      throw new Error(`Failed to read current worker difficulty: ${error.message}`);
    }
  }

  /**
   * Main orchestration method
   */
  async checkAndAdjust() {
    try {
      this.logger.info(`\n⏰ [${new Date().toLocaleString()}] Running difficulty check...`);

      const networkDifficulty = await this.fetchNetworkDifficulty();
      const currentWorkerDifficulty = await this.getCurrentWorkerDifficulty();
      
      const optimalDifficulty = this.calculator.calculateOptimal(
        networkDifficulty,
        currentWorkerDifficulty
      );

      this.logger.debug(`Network: ${networkDifficulty}, Current: ${currentWorkerDifficulty}, Optimal: ${optimalDifficulty}`);

      // Check if adjustment is needed
      if (this.shouldAdjust(currentWorkerDifficulty, optimalDifficulty)) {
        const percentChange = ((optimalDifficulty - currentWorkerDifficulty) / currentWorkerDifficulty * 100).toFixed(2);
        this.logger.warn(`📈 Difficulty change needed: ${currentWorkerDifficulty} → ${optimalDifficulty} (${percentChange}%)`);
        await this.updateWorkerDifficulty(optimalDifficulty);
      } else {
        const percentDiff = Math.abs((optimalDifficulty - currentWorkerDifficulty) / currentWorkerDifficulty) * 100;
        this.logger.success(`✓ Worker difficulty optimal (${optimalDifficulty}) - Diff: ${percentDiff.toFixed(2)}%`);
      }
    } catch (error) {
      this.logger.error(`Check failed: ${error.message}`);
    }
  }

  /**
   * Determine if adjustment is necessary
   */
  shouldAdjust(current, optimal) {
    if (current === null || current === undefined) {
      this.logger.debug(`Should adjust: Yes (no current difficulty set)`);
      return true;
    }
    
    // Adjust if difference is greater than 7.5%
    const percentDiff = Math.abs((optimal - current) / current) * 100;
    const shouldUpdate = percentDiff > 7.5;
    
    this.logger.debug(`Percent difference: ${percentDiff.toFixed(2)}% (threshold: 7.5%)`);
    this.logger.debug(`Should adjust: ${shouldUpdate ? 'Yes' : 'No'}`);
    
    return shouldUpdate;
  }

  /**
   * Update XMRig config with new worker difficulty
   */
  async updateWorkerDifficulty(newDifficulty) {
    try {
      await this.configManager.backupConfig();
      await this.configManager.updateDifficulty(newDifficulty);
      
      this.logger.success(`✅ Config updated! New difficulty: ${newDifficulty}`);
      this.logger.info(`⚡ Changes will take effect on next pool connection`);
    } catch (error) {
      this.logger.error(`Failed to update config: ${error.message}`);
      throw error;
    }
  }

  /**
   * Format large numbers for readability
   */
  formatDifficulty(num) {
    if (num >= 1e9) return (num / 1e9).toFixed(2) + ' B';
    if (num >= 1e6) return (num / 1e6).toFixed(2) + ' M';
    if (num >= 1e3) return (num / 1e3).toFixed(2) + ' K';
    return num.toFixed(0);
  }
}

module.exports = DifficultyAdjuster;
