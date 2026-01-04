require('dotenv').config();
const fs = require('fs').promises;
const path = require('path');
const Logger = require('./Logger');

class ConfigManager {
  constructor() {
    this.logger = new Logger();
    // Now properly reads from .env file
    this.configPath = process.env.XMRIG_CONFIG_PATH || './config.json';
    
    this.logger.debug(`ConfigManager initialized with path: ${this.configPath}`);
  }

  /**
   * Remove JSON comments before parsing
   * Strips out // comments from JSON
   */
  stripJsonComments(jsonString) {
    // Remove single-line comments (// ...)
    return jsonString
      .split('\n')
      .map(line => {
        // Find comment position
        const commentIndex = line.indexOf('//');
        if (commentIndex === -1) {
          return line;
        }
        // Check if // is inside a string
        const beforeComment = line.substring(0, commentIndex);
        const quoteCount = (beforeComment.match(/"/g) || []).length;
        
        // If odd number of quotes, the // is inside a string, keep it
        if (quoteCount % 2 === 1) {
          return line;
        }
        
        // Otherwise remove the comment
        return beforeComment;
      })
      .join('\n');
  }

  /**
   * Load XMRig config.json
   */
  async loadConfig() {
    try {
      let data = await fs.readFile(this.configPath, 'utf-8');
      
      // Strip comments from JSON
      data = this.stripJsonComments(data);
      
      return JSON.parse(data);
    } catch (error) {
      throw new Error(`Cannot read config at ${this.configPath}: ${error.message}`);
    }
  }

  /**
   * Get current difficulty from user string
   * Format: solo:ADDRESS.DIFFICULTY@MACHINEID
   * Example: solo:ZEPHYRMININGADDRESS.514207@MC
   */
  async getCurrentDifficulty() {
    try {
      const config = await this.loadConfig();
      
      if (!config.pools || !Array.isArray(config.pools) || config.pools.length === 0) {
        throw new Error('No pools found in config');
      }

      const userString = config.pools[0].user;
      
      // Pattern: solo:ADDRESS.DIFFICULTY@MACHINEID
      // Extract the difficulty between the last dot and @
      const difficultyMatch = userString.match(/\.(\d+)@/);
      
      if (!difficultyMatch) {
        this.logger.warn('⚠️  Could not extract difficulty from user string');
        this.logger.debug(`  User string: ${userString}`);
        return null;
      }

      const difficulty = parseInt(difficultyMatch[1], 10);
      this.logger.debug(`  Extracted difficulty: ${difficulty}`);
      return difficulty;
    } catch (error) {
      throw new Error(`Failed to read current difficulty: ${error.message}`);
    }
  }

  /**
   * Update worker difficulty in user string
   * Format: solo:ADDRESS.DIFFICULTY@MACHINEID
   */
  async updateDifficulty(newDifficulty) {
    try {
      const config = await this.loadConfig();

      // Ensure pools array exists
      if (!config.pools || !Array.isArray(config.pools) || config.pools.length === 0) {
        throw new Error('Invalid config: "pools" array not found');
      }

      // Update difficulty for all pools
      config.pools.forEach((pool, index) => {
        const userString = pool.user;
        
        // Extract current difficulty to display change
        const oldDiffMatch = userString.match(/\.(\d+)@/);
        const oldDifficulty = oldDiffMatch ? oldDiffMatch[1] : 'unknown';
        
        // Replace the difficulty: solo:ADDRESS.OLDDIFFICULTY@MACHINEID -> solo:ADDRESS.NEWDIFFICULTY@MACHINEID
        const updatedUser = userString.replace(/\.(\d+)@/, `.${newDifficulty}@`);
        
        pool.user = updatedUser;
        
        this.logger.info(`  Pool ${index + 1}: ${oldDifficulty} → ${newDifficulty}`);
        this.logger.debug(`  Old user string: ${userString}`);
        this.logger.debug(`  New user string: ${updatedUser}`);
      });

      // Save updated config
      await this.saveConfig(config);
    } catch (error) {
      throw new Error(`Failed to update difficulty: ${error.message}`);
    }
  }

  /**
   * Save config with pretty printing
   */
  async saveConfig(config) {
    try {
      const jsonString = JSON.stringify(config, null, 4);
      await fs.writeFile(this.configPath, jsonString, 'utf-8');
      this.logger.success(`📝 Config saved successfully`);
    } catch (error) {
      throw new Error(`Failed to save config: ${error.message}`);
    }
  }

  /**
   * Backup current config before making changes
   */
  async backupConfig() {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = `${this.configPath}.backup.${timestamp}`;
      
      const data = await fs.readFile(this.configPath, 'utf-8');
      await fs.writeFile(backupPath, data, 'utf-8');
      
      this.logger.info(`💾 Backup created: ${backupPath}`);
    } catch (error) {
      this.logger.warn(`Backup failed: ${error.message}`);
    }
  }
}

module.exports = ConfigManager;
