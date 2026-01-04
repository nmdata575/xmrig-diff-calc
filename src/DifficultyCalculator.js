const Logger = require('./Logger');

class DifficultyCalculator {
  constructor() {
    this.logger = new Logger();
    // Target: 10-30 second block time (average 20s for 1 share)
    this.targetShareTime = parseFloat(process.env.TARGET_SHARE_TIME || '20'); // seconds
  }

  /**
   * Calculate optimal worker difficulty based on network difficulty
   * 
   * Formula:
   * Worker Difficulty = Network Difficulty × Ratio
   * 
   * Example:
   * Network Difficulty: 11,600,000,000
   * Ratio: 0.00005 (0.005%)
   * Worker Difficulty: 580,000
   */
  calculateOptimal(networkDifficulty, currentDifficulty) {
    this.logger.debug(`=== Difficulty Calculation ===`);
    this.logger.debug(`Network Difficulty Input: ${networkDifficulty}`);
    this.logger.debug(`Current Worker Difficulty: ${currentDifficulty}`);

    // Validate input
    if (!networkDifficulty || networkDifficulty <= 0) {
      throw new Error('Invalid network difficulty provided');
    }

    // Strategy: Set worker difficulty to a small percentage of network difficulty
    // This ensures worker gets shares in reasonable timeframe
    const difficultyRatio = parseFloat(process.env.DIFFICULTY_RATIO || '0.00005'); // 0.005% by default
    
    this.logger.debug(`Difficulty Ratio: ${(difficultyRatio * 100).toFixed(6)}%`);
    
    let optimalDifficulty = Math.floor(networkDifficulty * difficultyRatio);

    this.logger.debug(`Raw Optimal (before constraints): ${optimalDifficulty}`);

    // Apply constraints
    const minDifficulty = parseInt(process.env.MIN_DIFFICULTY || '300000', 10);
    const maxDifficulty = parseInt(process.env.MAX_DIFFICULTY || '1200000', 10);

    this.logger.debug(`Min Difficulty Constraint: ${minDifficulty}`);
    this.logger.debug(`Max Difficulty Constraint: ${maxDifficulty}`);

    optimalDifficulty = Math.max(minDifficulty, Math.min(optimalDifficulty, maxDifficulty));

    this.logger.debug(`After Constraints: ${optimalDifficulty}`);

    // Round to nearest 1000 for cleaner values
    optimalDifficulty = Math.round(optimalDifficulty / 1000) * 1000;

    this.logger.debug(`Final Optimal Difficulty: ${optimalDifficulty}`);
    this.logger.info(`🧮 Calculated optimal difficulty: ${optimalDifficulty}`);

    return optimalDifficulty;
  }

  /**
   * Advanced calculation with hashrate consideration
   * Use if you know your average hashrate
   */
  calculateWithHashRate(networkDifficulty, estimatedHashRate) {
    // Assuming network has ~50 MH/s average
    const estimatedNetworkHashRate = parseInt(process.env.NETWORK_HASH_RATE || '50000000', 10); // 50 MH/s
    
    const ratio = estimatedHashRate / estimatedNetworkHashRate;
    const optimalDifficulty = Math.floor(networkDifficulty * ratio);

    return Math.max(300000, Math.min(1200000, optimalDifficulty));
  }
}

module.exports = DifficultyCalculator;
