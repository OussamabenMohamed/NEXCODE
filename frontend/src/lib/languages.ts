export type LanguageId = "python" | "c" | "cpp" | "csharp" | "java" | "javascript" | "rust";

export interface LanguageOption {
  id: LanguageId;
  label: string;
  monaco: string;
  template: string;
}

// Starter code reads all of standard input and prints to standard output,
// which is how every problem is judged.
export const LANGUAGES: LanguageOption[] = [
  {
    id: "python",
    label: "Python 3",
    monaco: "python",
    template: `import sys

def main():
    data = sys.stdin.read().split()
    # Write your solution here
    print(" ".join(data))

main()
`,
  },
  {
    id: "c",
    label: "C",
    monaco: "c",
    template: `#include <stdio.h>

int main(void) {
    long long a, b;
    if (scanf("%lld %lld", &a, &b) != 2) return 0;
    /* Write your solution here */
    printf("%lld\\n", a + b);
    return 0;
}
`,
  },
  {
    id: "cpp",
    label: "C++",
    monaco: "cpp",
    template: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    long long a, b;
    cin >> a >> b;
    // Write your solution here
    cout << a + b << "\\n";
    return 0;
}
`,
  },
  {
    id: "csharp",
    label: "C#",
    monaco: "csharp",
    template: `using System;

public class Program
{
    public static void Main()
    {
        var parts = Console.In.ReadToEnd().Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
        // Write your solution here
        Console.WriteLine(string.Join(" ", parts));
    }
}
`,
  },
  {
    id: "java",
    label: "Java",
    monaco: "java",
    template: `import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
        StringTokenizer st = new StringTokenizer(in.readLine());
        long a = Long.parseLong(st.nextToken());
        long b = Long.parseLong(st.nextToken());
        // Write your solution here
        System.out.println(a + b);
    }
}
`,
  },
  {
    id: "javascript",
    label: "JavaScript (Node.js)",
    monaco: "javascript",
    template: `const data = require("fs").readFileSync(0, "utf8").trim().split(/\\s+/);
// Write your solution here
console.log(data.join(" "));
`,
  },
  {
    id: "rust",
    label: "Rust",
    monaco: "rust",
    template: `use std::io::{self, Read};

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let nums: Vec<i64> = input.split_whitespace().map(|x| x.parse().unwrap()).collect();
    // Write your solution here
    println!("{}", nums.iter().sum::<i64>());
}
`,
  },
];

export const LANGUAGE_BY_ID: Record<LanguageId, LanguageOption> = Object.fromEntries(
  LANGUAGES.map((l) => [l.id, l]),
) as Record<LanguageId, LanguageOption>;
