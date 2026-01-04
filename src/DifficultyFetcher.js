const axios = require('axios');
const cheerio = require('cheerio');
const Logger = require('./Logger');

class DifficultyFetcher {
  constructor() {
    this.logger = new Logger();
    
    // Configure axios (without retry for now)
    this.axiosInstance = axios.create({
      timeout: 10000
    });

    this.sources = {
      explorer: {
        url: 'https://explorer.zephyrprotocol.com',
        name: '🔗 Zephyr Explorer',
        parser: this.parseExplorer.bind(this)
      },
      miningPoolStats: {
        url: 'https://miningpoolstats.stream/zephyr',
        name: '📊 MiningPoolStats',
        parser: this.parseMiningPoolStats.bind(this)
      },
      blockchair: {
        url: 'https://blockchair.com/zephyr/stats',
        name: '⛓️  Blockchair',
        parser: this.parseBlockchair.bind(this)
      }
    };

    this.lastSuccessfulSource = null;
  }

  /**
   * Main method: Try all sources in order
   */
  async fetchDifficulty() {
    // Try last successful source first
    if (this.lastSuccessfulSource) {
      try {
        this.logger.debug(`Trying last successful source: ${this.lastSuccessfulSource}`);
        const difficulty = await this.sources[this.lastSuccessfulSource].parser();
        return difficulty;
      } catch (error) {
        this.logger.warn(`Last successful source failed, trying others...`);
        this.lastSuccessfulSource = null;
      }
    }

    // Try all sources in order
    const sourceKeys = Object.keys(this.sources);
    
    for (const sourceKey of sourceKeys) {
      try {
        const source = this.sources[sourceKey];
        this.logger.info(`🔄 Fetching from ${source.name}...`);
        
        const difficulty = await source.parser();
        
        this.lastSuccessfulSource = sourceKey;
        this.logger.success(`✅ Successfully fetched from ${source.name}`);
        
        return difficulty;
      } catch (error) {
        this.logger.warn(`❌ ${this.sources[sourceKey].name} failed: ${error.message}`);
        continue;
      }
    }

    throw new Error('All difficulty sources failed. Check network connection.');
  }

  /**
   * Parse Zephyr Explorer
   * Looks for: "Network difficulty: 11750947427"
   */
  async parseExplorer() {
    try {
      const response = await this.axiosInstance.get(
        'https://explorer.zephyrprotocol.com',
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
          }
        }
      );

      const $ = cheerio.load(response.data);
      let difficulty = null;

      // Strategy 1: Look for text containing "Network difficulty"
      const fullText = $.text();
      
      // Pattern: "Network difficulty: 11750947427"
      const difficultyMatch = fullText.match(/network\s+difficulty[:\s]+(\d+)/i);
      
      if (difficultyMatch) {
        difficulty = this.parseNumber(difficultyMatch[1]);
        this.logger.debug(`Found via text pattern: ${difficultyMatch[0]}`);
      }

      // Strategy 2: If pattern didn't work, search through all elements
      if (!difficulty) {
        $('*').each((i, elem) => {
          const text = $(elem).text();
          
          // Look for elements containing "difficulty"
          if (text.toLowerCase().includes('difficulty') && text.match(/\d+/)) {
            const match = text.match(/(\d+)/);
            if (match) {
              const num = parseInt(match[1], 10);
              
              // Only accept numbers that look like network difficulty (> 1 billion)
              if (num > 1000000000) {
                difficulty = num;
                this.logger.debug(`Found via element scan: "${text}"`);
                return false; // Break loop
              }
            }
          }
        });
      }

      // Strategy 3: Look for specific stat container patterns
      if (!difficulty) {
        const stats = $('*[class*="difficulty"], *[data*="difficulty"], *[id*="difficulty"]');
        stats.each((i, elem) => {
          const text = $(elem).text();
          const match = text.match(/(\d+)/);
          
          if (match) {
            const num = parseInt(match[1], 10);
            if (num > 1000000000) {
              difficulty = num;
              this.logger.debug(`Found via stat container: ${text}`);
              return false;
            }
          }
        });
      }

      // Strategy 4: Get all large numbers from page and use the one associated with "difficulty"
      if (!difficulty) {
        const allNumbers = fullText.match(/(\d{10,})/g) || [];
        const uniqueNumbers = [...new Set(allNumbers)];
        
        if (uniqueNumbers.length > 0) {
          // Find the number closest to "difficulty" text
          const diffIndex = fullText.toLowerCase().indexOf('difficulty');
          if (diffIndex !== -1) {
            // Get text around difficulty word
            const contextStart = Math.max(0, diffIndex - 200);
            const contextEnd = Math.min(fullText.length, diffIndex + 200);
            const context = fullText.substring(contextStart, contextEnd);
            
            // Find the first large number in this context
            const contextMatch = context.match(/(\d{10,})/);
            if (contextMatch) {
              difficulty = this.parseNumber(contextMatch[1]);
              this.logger.debug(`Found via context scan: ${contextMatch[1]}`);
            }
          }
        }
      }

      if (!difficulty) {
        throw new Error('Could not find difficulty element on explorer page');
      }

      this.logger.info(`📊 Explorer - Difficulty: ${this.formatDifficulty(difficulty)}`);
      return difficulty;

    } catch (error) {
      throw new Error(`Explorer parsing failed: ${error.message}`);
    }
  }

  /**
   * Parse MiningPoolStats
   */
  async parseMiningPoolStats() {
    try {
      const response = await this.axiosInstance.get(
        'https://miningpoolstats.stream/zephyr',
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
          }
        }
      );

      const $ = cheerio.load(response.data);

      // Look for network difficulty on miningpoolstats
      let difficulty = null;

      // First, try to find it in table rows or specific elements
      $('*').each((i, elem) => {
        const text = $(elem).text();
        
        // Look for "Network Difficulty" text
        if (text.toLowerCase().includes('network difficulty')) {
          const parent = $(elem).closest('tr, div, li, span, td');
          const fullText = parent.text();
          
          // Extract ALL numbers with commas
          // Pattern: matches numbers like "11,482,165,611"
          const numbers = fullText.match(/[\d,]+/g);
          
          if (numbers && numbers.length > 0) {
            // Try each number, use the largest one (likely the difficulty)
            const parsed = numbers
              .map(num => this.parseNumber(num))
              .filter(num => num > 100000); // Filter out small numbers
            
            if (parsed.length > 0) {
              difficulty = Math.max(...parsed); // Use the largest number
              return false;
            }
          }
        }
      });

      // If not found, search for patterns like "Difficulty: 11,482,165,611"
      if (!difficulty) {
        const text = $.text();
        const matches = text.match(/difficulty[:\s]+[\d,]+/gi);
        
        if (matches && matches.length > 0) {
          const lastMatch = matches[matches.length - 1];
          const numbers = lastMatch.match(/[\d,]+/g);
          
          if (numbers) {
            difficulty = this.parseNumber(numbers[0]);
          }
        }
      }

      if (!difficulty) {
        throw new Error('Could not find difficulty on miningpoolstats');
      }

      this.logger.info(`📊 MiningPoolStats - Difficulty: ${this.formatDifficulty(difficulty)}`);
      return difficulty;

    } catch (error) {
      throw new Error(`MiningPoolStats parsing failed: ${error.message}`);
    }
  }

  /**
   * Parse Blockchair (bonus source)
   */
  async parseBlockchair() {
    try {
      const response = await this.axiosInstance.get(
        'https://blockchair.com/zephyr/stats',
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
          }
        }
      );

      const $ = cheerio.load(response.data);
      let difficulty = null;

      // Blockchair typically uses specific data attributes
      $('[data-stat-name="difficulty"]').each((i, elem) => {
        const value = $(elem).attr('data-stat-value') || $(elem).text();
        if (value) {
          difficulty = this.parseNumber(value);
          return false;
        }
      });

      // Fallback: search text content
      if (!difficulty) {
        const text = $.text();
        const matches = text.match(/difficulty[:\s]+[\d,]+\.?\d*/i);
        if (matches) {
          const numbers = matches[0].match(/[\d,]+\.?\d*/);
          if (numbers) {
            difficulty = this.parseNumber(numbers[0]);
          }
        }
      }

      if (!difficulty) {
        throw new Error('Could not find difficulty on blockchair');
      }

      this.logger.info(`📊 Blockchair - Difficulty: ${this.formatDifficulty(difficulty)}`);
      return difficulty;

    } catch (error) {
      throw new Error(`Blockchair parsing failed: ${error.message}`);
    }
  }

  /**
   * Parse number strings with commas, decimals, scientific notation
   * 
   * Examples:
   *   "11750947427" → 11750947427
   *   "11,750,947,427" → 11750947427
   *   "1.25e9" → 1250000000
   *   "1.25B" → 1250000000
   *   "12.5M" → 12500000
   *   "1500K" → 1500000
   */
  parseNumber(str) {
    if (typeof str !== 'string') {
      return parseFloat(str);
    }
    
    const original = str.trim();
    
    // Handle scientific notation (e.g., "1.25e9")
    if (original.toLowerCase().includes('e')) {
      const num = parseFloat(original);
      if (!isNaN(num) && num > 0) {
        this.logger.debug(`Parsed "${original}" (scientific) → ${num}`);
        return num;
      }
    }
    
    // Handle suffix notation (e.g., "1.25B", "12.5M", "1.5K")
    const suffixMatch = original.match(/^([\d.]+)\s*([BTMK])?$/i);
    if (suffixMatch) {
      let num = parseFloat(suffixMatch[1]);
      const suffix = suffixMatch[2]?.toUpperCase();
      
      if (!isNaN(num) && num > 0) {
        if (suffix === 'B') num *= 1e9;
        else if (suffix === 'T') num *= 1e12;
        else if (suffix === 'M') num *= 1e6;
        else if (suffix === 'K') num *= 1e3;
        
        this.logger.debug(`Parsed "${original}" (suffix) → ${num}`);
        return num;
      }
    }
    
    // Handle comma-separated numbers (e.g., "11,750,947,427")
    const cleaned = original.replace(/,/g, '').trim();
    const num = parseFloat(cleaned);
    
    if (isNaN(num) || num === 0) {
      throw new Error(`Could not parse number from: ${original}`);
    }
    
    this.logger.debug(`Parsed "${original}" → ${num}`);
    return num;
  }

  /**
   * Format large numbers for readability
   * 
   * Examples:
   *   11750947427 → "11.75 B"
   *   12500000 → "12.50 M"
   *   1500000 → "1.50 M"
   *   1234 → "1.23 K"
   */
  formatDifficulty(num) {
    if (num >= 1e9) return (num / 1e9).toFixed(2) + ' B';
    if (num >= 1e6) return (num / 1e6).toFixed(2) + ' M';
    if (num >= 1e3) return (num / 1e3).toFixed(2) + ' K';
    return num.toFixed(0);
  }
}

module.exports = DifficultyFetcher;
