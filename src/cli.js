const { Command } = require('commander');
const chalk = require('chalk');
const fs = require('fs');
const path = require('path');

const program = new Command();

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toFixed(2)} ${units[i]}`;
}

function getSize(dir, exclude = []) {
  let total = 0;
  const items = fs.readdirSync(dir);
  
  for (const item of items) {
    const fullPath = path.join(dir, item);
    if (exclude.some(e => fullPath.includes(e))) continue;
    
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      total += getSize(fullPath, exclude);
    } else {
      total += stat.size;
    }
  }
  
  return total;
}

function getTree(dir, options = {}, prefix = '', isLast = true) {
  const items = [];
  let entries;
  
  try {
    entries = fs.readdirSync(dir).map(name => {
      const fullPath = path.join(dir, name);
      const stat = fs.statSync(fullPath);
      return { name, fullPath, isDir: stat.isDirectory(), size: stat.size };
    });
  } catch {
    return items;
  }

  entries.sort((a, b) => b.isDir - a.isDir || b.size - a.size);
  if (options.limit) entries = entries.slice(0, options.limit);

  entries.forEach((entry, index) => {
    const isLastItem = index === entries.length - 1;
    const connector = isLastItem ? '└── ' : '├── ';
    const size = entry.isDir ? getSize(entry.fullPath, options.exclude || []) : entry.size;
    
    items.push({
      name: prefix + connector + entry.name,
      size,
      isDir: entry.isDir
    });

    if (entry.isDir) {
      const extension = isLastItem ? '    ' : '│   ';
      items.push(...getTree(entry.fullPath, options, prefix + extension, isLastItem));
    }
  });

  return items;
}

program
  .name('dirsize')
  .description('Directory size analyzer')
  .version('1.0.0');

program
  .command('analyze [dir]')
  .description('Analyze directory size')
  .option('-e, --exclude <patterns>', 'Exclude patterns (comma separated)', 'node_modules,.git')
  .action(async (dir = '.', options) => {
    try {
      const targetDir = path.resolve(dir);
      const exclude = options.exclude.split(',').map(e => e.trim());
      
      console.log(chalk.cyan(`\n📂 Analyzing: ${targetDir}\n`));
      
      const totalSize = getSize(targetDir, exclude);
      console.log(chalk.bold(`Total size: ${formatBytes(totalSize)}\n`));
      
      const entries = fs.readdirSync(targetDir).map(name => {
        const fullPath = path.join(targetDir, name);
        const stat = fs.statSync(fullPath);
        return { name, fullPath, isDir: stat.isDirectory() };
      });

      const sizes = entries.map(e => ({
        name: e.name,
        size: e.isDir ? getSize(e.fullPath, exclude) : fs.statSync(e.fullPath).size,
        isDir: e.isDir
      }));

      sizes.sort((a, b) => b.size - a.size);

      sizes.forEach(item => {
        const color = item.isDir ? chalk.blue : chalk.white;
        const icon = item.isDir ? '📁' : '📄';
        console.log(`${icon} ${color(item.name.padEnd(30))} ${formatBytes(item.size).padStart(10)}`);
      });
      console.log();
    } catch (error) {
      console.log(chalk.red(`❌ Error: ${error.message}`));
    }
  });

program
  .command('tree [dir]')
  .description('Show directory tree with sizes')
  .option('-l, --limit <n>', 'Max items per directory', '10')
  .option('-e, --exclude <patterns>', 'Exclude patterns', 'node_modules,.git')
  .action(async (dir = '.', options) => {
    try {
      const targetDir = path.resolve(dir);
      console.log(chalk.cyan(targetDir));
      
      const tree = getTree(targetDir, {
        limit: parseInt(options.limit),
        exclude: options.exclude.split(',').map(e => e.trim())
      });

      tree.forEach(item => {
        const sizeColor = item.size > 1024 * 1024 ? chalk.yellow : chalk.gray;
        console.log(`${item.name} ${sizeColor(formatBytes(item.size))}`);
      });
    } catch (error) {
      console.log(chalk.red(`❌ Error: ${error.message}`));
    }
  });

program
  .command('duplicates [dir]')
  .description('Find duplicate files')
  .action(async (dir = '.') => {
    try {
      const crypto = require('crypto');
      const targetDir = path.resolve(dir);
      const hashes = new Map();

      function scan(directory) {
        const items = fs.readdirSync(directory);
        for (const item of items) {
          const fullPath = path.join(directory, item);
          const stat = fs.statSync(fullPath);
          
          if (stat.isDirectory()) {
            scan(fullPath);
          } else {
            const content = fs.readFileSync(fullPath);
            const hash = crypto.createHash('md5').update(content).digest('hex');
            
            if (!hashes.has(hash)) {
              hashes.set(hash, []);
            }
            hashes.get(hash).push(fullPath);
          }
        }
      }

      scan(targetDir);
      
      const duplicates = Array.from(hashes.values()).filter(files => files.length > 1);
      
      if (duplicates.length === 0) {
        console.log(chalk.green('✅ No duplicates found'));
        return;
      }

      console.log(chalk.yellow(`\n⚠️  Found ${duplicates.length} duplicate groups:\n`));
      
      duplicates.forEach((files, i) => {
        console.log(chalk.cyan(`Group ${i + 1}:`));
        files.forEach(f => console.log(`  ${f}`));
        console.log();
      });
    } catch (error) {
      console.log(chalk.red(`❌ Error: ${error.message}`));
    }
  });

program.parse();
