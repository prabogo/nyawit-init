import { createInterface } from "node:readline/promises";

export interface Choice {
  id: string;
  label: string;
  hint?: string;
}

export async function askLine(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

export async function confirm(
  question: string,
  defaultValue: boolean,
): Promise<boolean> {
  const suffix = defaultValue ? "(Y/n)" : "(y/N)";
  const answer = (await askLine(`${question} ${suffix} `)).toLowerCase();
  if (answer === "") {
    return defaultValue;
  }
  return answer === "y" || answer === "yes";
}

export async function chooseMany(
  question: string,
  choices: Choice[],
): Promise<string[]> {
  if (choices.length === 0) {
    return [];
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return chooseManyFallback(question, choices);
  }
  return chooseManyInteractive(question, choices);
}

async function chooseManyFallback(
  question: string,
  choices: Choice[],
): Promise<string[]> {
  process.stdout.write(`${question}\n`);
  choices.forEach((choice, index) => {
    const hint = choice.hint ? ` ${choice.hint}` : "";
    process.stdout.write(`  ${index + 1}) ${choice.label}${hint}\n`);
  });
  for (;;) {
    const answer = await askLine(
      `Select (comma separated, "all", or blank to skip): `,
    );
    if (answer === "") {
      return [];
    }
    if (answer.toLowerCase() === "all") {
      return choices.map((choice) => choice.id);
    }
    const selected = new Set<string>();
    let valid = true;
    for (const part of answer.split(/[,\s]+/).filter(Boolean)) {
      const index = Number(part);
      const byIndex =
        Number.isInteger(index) && index >= 1 && index <= choices.length
          ? choices[index - 1]
          : undefined;
      const byId = choices.find((choice) => choice.id === part);
      const match = byIndex ?? byId;
      if (match) {
        selected.add(match.id);
      } else {
        valid = false;
        process.stdout.write(`  Unknown selection: ${part}\n`);
      }
    }
    if (valid && selected.size > 0) {
      return [...selected];
    }
  }
}

function chooseManyInteractive(
  question: string,
  choices: Choice[],
): Promise<string[]> {
  const stdout = process.stdout;
  const stdin = process.stdin;
  let cursor = 0;
  const selected = new Set<number>();
  let firstDraw = true;
  const lineCount = choices.length + 2;

  const renderChoice = (choice: Choice, index: number): string => {
    const pointer = index === cursor ? "\x1b[36m>\x1b[0m" : " ";
    const box = selected.has(index) ? "\x1b[32m[x]\x1b[0m" : "[ ]";
    const hint = choice.hint ? ` ${choice.hint}` : "";
    return `${pointer} ${box} ${choice.label}${hint}`;
  };

  const draw = () => {
    if (!firstDraw) {
      stdout.write(`\x1b[${lineCount}A`);
    }
    firstDraw = false;
    stdout.write("\x1b[J");
    stdout.write(`${question}\n`);
    choices.forEach((choice, index) => {
      stdout.write(`${renderChoice(choice, index)}\n`);
    });
    stdout.write("\x1b[2mUp/Down move · Space toggle · A all · Enter confirm\x1b[0m\n");
  };

  return new Promise<string[]>((resolve) => {
    const wasRaw = stdin.isRaw;
    const cleanup = () => {
      stdin.setRawMode?.(wasRaw ?? false);
      stdin.pause();
      stdin.off("data", onData);
    };
    const finish = () => {
      cleanup();
      stdout.write("\x1b[1A\x1b[J");
      resolve([...selected].sort((a, b) => a - b).map((index) => choices[index]!.id));
    };
    const move = (delta: number) => {
      cursor = (cursor + delta + choices.length) % choices.length;
    };
    const onData = (chunk: Buffer) => {
      const data = chunk.toString("utf8");
      for (let i = 0; i < data.length; i += 1) {
        const char = data[i];
        if (char === "\u001b") {
          const sequence = data.slice(i, i + 3);
          if (sequence === "\u001b[A") {
            move(-1);
            i += 2;
          } else if (sequence === "\u001b[B") {
            move(1);
            i += 2;
          }
          draw();
          continue;
        }
        if (char === "\u0003") {
          cleanup();
          stdout.write("\n");
          process.exit(130);
        } else if (char === "\r" || char === "\n") {
          finish();
          return;
        } else if (char === " ") {
          if (selected.has(cursor)) {
            selected.delete(cursor);
          } else {
            selected.add(cursor);
          }
        } else if (char === "a" || char === "A") {
          if (selected.size === choices.length) {
            selected.clear();
          } else {
            choices.forEach((_, index) => selected.add(index));
          }
        } else if (char === "k" || char === "K") {
          move(-1);
        } else if (char === "j" || char === "J") {
          move(1);
        }
        draw();
      }
    };
    draw();
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

export async function askHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return askLine(question);
  }
  process.stdout.write(question);
  return new Promise<string>((resolve) => {
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    let value = "";
    const finish = () => {
      stdin.setRawMode?.(wasRaw ?? false);
      stdin.pause();
      stdin.off("data", onData);
      process.stdout.write("\n");
    };
    const onData = (chunk: Buffer) => {
      for (const char of chunk.toString("utf8")) {
        if (char === "\u0003") {
          finish();
          process.exit(130);
        } else if (char === "\r" || char === "\n") {
          finish();
          resolve(value);
          return;
        } else if (char === "\u007f" || char === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
        } else {
          value += char;
          process.stdout.write("*");
        }
      }
    };
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}