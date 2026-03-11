import fs from 'fs';
import path from 'path';

const searchDir = path.join(process.cwd(), 'src');

function walk(dir) {
    let results = [];
    const list = fs.readdirSync(dir);
    list.forEach(file => {
        file = path.join(dir, file);
        const stat = fs.statSync(file);
        if (stat && stat.isDirectory()) {
            results = results.concat(walk(file));
        } else if (file.endsWith('.tsx') || file.endsWith('.ts')) {
            results.push(file);
        }
    });
    return results;
}

const files = walk(searchDir);
let changedFiles = 0;

files.forEach(file => {
    let content = fs.readFileSync(file, 'utf8');
    let newContent = content;

    // Normalizing `bg-foreground/30 dark:bg-foreground/30 dark:bg-black/30` 
    // to cleaner light mode `bg-foreground/5 dark:bg-black/30`
    const redundancyRegex = /bg-foreground\/(\d+)\s+dark:bg-foreground\/\1\s+dark:bg-black\/\1/g;
    newContent = newContent.replace(redundancyRegex, 'bg-foreground/5 dark:bg-black/$1');

    // Also fixing cases where it's `bg-foreground/30 dark:bg-black/30` to `bg-foreground/5 dark:bg-black/30` 
    // to improve light mode brightness
    const opacityRegex = /bg-foreground\/([2-9]0)\s+dark:bg-black\/\1/g;
    newContent = newContent.replace(opacityRegex, 'bg-foreground/5 dark:bg-black/$1');

    // Also look for divide-white/10 and convert to divide-border/10
    newContent = newContent.replace(/divide-white\/10/g, 'divide-border/10');

    // Also change dark text-white/40 variables to text-foreground/40 
    newContent = newContent.replace(/text-white\/([0-9]+)/g, 'text-foreground/$1');

    if (content !== newContent) {
        fs.writeFileSync(file, newContent);
        changedFiles++;
    }
});

console.log(`Updated ${changedFiles} files with dashboard light mode contrast fixes.`);
