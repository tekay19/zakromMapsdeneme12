const fs = require('fs');
const path = require('path');

let changedFiles = 0;

function processContent(content) {
    let original = content;

    // 1. text-gray-400,300,500 -> text-muted-foreground (unless already handled)
    content = content.replace(/(?<!dark:)\b([a-z-]*:)?text-gray-(300|400|500)\b/g, (match, prefix) => {
        prefix = prefix || '';
        if (prefix.includes('hover:')) return match; // Leave gray hover states for now or swap if needed
        return `${prefix}text-muted-foreground`;
    });

    // 2. text-foreground/X -> text-foreground/Y dark:text-foreground/X
    content = content.replace(/(?<!dark:)\b([a-z-]*:)?text-foreground\/(30|40|50)\b/g, (match, prefix, opacity) => {
        prefix = prefix || '';
        if (opacity === '30') return `${prefix}text-foreground/50 dark:${prefix}text-foreground/30`;
        if (opacity === '40') return `${prefix}text-foreground/60 dark:${prefix}text-foreground/40`;
        if (opacity === '50') return `${prefix}text-foreground/70 dark:${prefix}text-foreground/50`;
        return match;
    });

    // 3. border-border/X -> border-border/Y dark:border-border/X
    content = content.replace(/(?<!dark:)\b([a-z-]*:)?border-border\/(5|10|15|20)\b/g, (match, prefix, opacity) => {
        prefix = prefix || '';
        if (opacity === '5') return `${prefix}border-border/30 dark:${prefix}border-border/5`;
        if (opacity === '10') return `${prefix}border-border/40 dark:${prefix}border-border/10`;
        if (opacity === '15') return `${prefix}border-border/50 dark:${prefix}border-border/15`;
        if (opacity === '20') return `${prefix}border-border/60 dark:${prefix}border-border/20`;
        return match;
    });

    return content;
}

function traverse(dir) {
    if (!fs.existsSync(dir)) return;
    const files = fs.readdirSync(dir);
    for (const file of files) {
        const fullPath = path.join(dir, file);
        if (fs.statSync(fullPath).isDirectory()) {
            traverse(fullPath);
        } else if (fullPath.endsWith('.tsx') || fullPath.endsWith('.ts')) {
            const content = fs.readFileSync(fullPath, 'utf8');
            const newContent = processContent(content);
            if (content !== newContent) {
                fs.writeFileSync(fullPath, newContent, 'utf8');
                changedFiles++;
                console.log('Fixed', fullPath);
            }
        }
    }
}

const baseDir = 'c:/Users/semih/Downloads/mapsSass/mapsSass/src';
traverse(path.join(baseDir, 'app', 'dashboard'));
traverse(path.join(baseDir, 'components'));

console.log('Total fixed files:', changedFiles);
