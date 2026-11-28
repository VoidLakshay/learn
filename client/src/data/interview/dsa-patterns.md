---
id: dsa-patterns
title: DSA Interview Strategy & Patterns
group: Design & Practice
icon: 🧩
summary: How to run a coding interview, Big-O and amortised analysis, and the main NeetCode patterns with how to recognise them and JavaScript templates.
---

## How do you run a coding interview from start to finish? {mid}

### Short answer
I follow the same steps every time: clarify the problem, write examples, state a brute force solution, optimise it with a pattern, code it cleanly, test with examples and edge cases, and state time and space complexity. I talk the whole time so the interviewer can follow my thinking.

### Deep dive
1. **Clarify** (2 to 3 minutes): input types and sizes, duplicates, negative numbers, empty input, sorted or not, what to return if there is no answer, can I modify the input. Constraints hint at the target complexity: n up to 10^5 means O(n log n) or better, n up to 20 means exponential is fine.
2. **Examples**: write one normal case and one edge case. Walk one through by hand.
3. **Brute force**: say it out loud with its complexity. It proves you understand the problem and gives a base.
4. **Optimise**: ask what repeated work exists. Think of the pattern: hash map, two pointers, sliding window, sorting, heap, DP, graph search.
5. **Agree on the plan** before coding. "Is this approach OK?"
6. **Code**: use clear names, small helper functions, no clever tricks. Keep talking.
7. **Test**: trace your code with the example, then edge cases: empty, one element, duplicates, large values.
8. **Complexity**: time and space, including recursion stack.

If stuck, say what you know: "I can do it in O(n^2). I think a hash map could remove the inner loop. Let me check." Hints are normal. Silence is not.

### Senior-level insight
- Seniors are judged on communication and judgement as much as the answer: clear trade-offs, clean code, and testing without being asked.
- Do not jump to code. A wrong approach coded fast is worse than a correct approach discussed first.
- If you have seen the problem before, say so, and still explain it properly.

### Follow-ups interviewers ask
- Can you do it with less memory? (Space trade-offs, in-place.)
- What if the input does not fit in memory? (Streaming, external sort.)
- How would you test this in production? (Unit tests, property tests.)

## Explain Big-O, and what is amortised analysis? {mid}

### Short answer
Big-O describes how the running time or memory grows as input size n grows, ignoring constants. Amortised analysis gives the average cost per operation over a long sequence, even if some single operations are expensive. A dynamic array push is O(1) amortised although a resize costs O(n).

### Deep dive
Common classes, from fast to slow: O(1), O(log n) binary search, O(n) one pass, O(n log n) sorting, O(n^2) double loop, O(2^n) subsets, O(n!) permutations.

Rules to calculate:
- Sequential steps add: O(n) + O(n) = O(n).
- Nested loops multiply: O(n) loops of O(m) = O(n*m).
- Drop constants and lower terms: 3n^2 + 5n = O(n^2).
- Recursion: count the number of calls times the work per call. Fibonacci naive is O(2^n). With memoisation, O(n).
- Keep different inputs separate: O(n + m), not O(n).

**Space** includes the recursion stack. DFS on a skewed tree uses O(n) stack.

**Amortised example**: a dynamic array doubles its capacity when full. Pushing n items copies 1 + 2 + 4 + ... + n/2 items in total, less than 2n. So total work is O(n), which is O(1) per push on average. Another example is a monotonic stack: each element is pushed once and popped at most once, so a loop with an inner `while` is still O(n) in total.

```js
// looks like O(n^2), but each index is pushed and popped once: O(n)
function nextGreater(nums) {
  const res = Array(nums.length).fill(-1), stack = [];
  for (let i = 0; i < nums.length; i++) {
    while (stack.length && nums[stack.at(-1)] < nums[i]) res[stack.pop()] = nums[i];
    stack.push(i);
  }
  return res;
}
```

### Senior-level insight
- Big-O hides constants. For small n, a simple O(n^2) can beat a complex O(n log n). Say this, but still give the asymptotic answer.
- Hash map operations are O(1) average, O(n) worst case. Mention collisions.
- Sorting in JS: `arr.sort()` sorts as strings by default. Always pass `(a, b) => a - b` for numbers.

### Follow-ups interviewers ask
- What is the complexity of building a heap? (O(n) with bottom-up heapify.)
- Why is string concatenation in a loop sometimes O(n^2)? (Copying, depends on engine.)
- Best, average and worst case? (Quick sort example.)

## How do you recognise and solve arrays and hashing problems? {mid}

### Short answer
Use a hash map or set when you need fast lookups, counting, duplicates, or grouping, and want to trade memory for speed. The template is: loop once, store what you have seen, and check if the needed complement or count already exists. This usually turns O(n^2) into O(n).

### Deep dive
**Recognise it**: "find two items that...", "does it contain duplicate", "count frequency", "group anagrams", "first non-repeating", "subarray with sum k" (prefix sums plus a map).

**Template** (Two Sum):
```js
function twoSum(nums, target) {
  const seen = new Map(); // value -> index
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need), i];
    seen.set(nums[i], i);
  }
  return [];
}
```
Time O(n), space O(n).

**Other variants**:
- **Frequency map**: count characters, then compare. Group anagrams uses a sorted string or a 26-count array as the key.
- **Set for membership**: longest consecutive sequence. Put all numbers in a set, and only start counting from numbers where `n - 1` is not in the set. That is O(n).
- **Prefix sum plus map**: number of subarrays with sum k. Keep a running sum, and count how many times `sum - k` appeared before.

```js
function subarraySum(nums, k) {
  const count = new Map([[0, 1]]);
  let sum = 0, ans = 0;
  for (const n of nums) {
    sum += n;
    ans += count.get(sum - k) ?? 0;
    count.set(sum, (count.get(sum) ?? 0) + 1);
  }
  return ans;
}
```

### Senior-level insight
- Use `Map` instead of plain objects for arbitrary keys (no prototype key issues, preserves types).
- Ask if a sorted array is allowed. Sorting plus two pointers can use O(1) extra space.
- Check duplicates in Two Sum: set the map after the check so you do not use the same element twice.

### Follow-ups interviewers ask
- Can you do it without extra space? (Sort and two pointers.)
- What if the array is huge? (Streaming and approximate structures.)
- What are hash collisions? (Buckets, worst case O(n).)

## What is the two pointers pattern, and when do you use it? {mid}

### Short answer
Two pointers uses two indexes that move through the data under a rule, instead of nested loops. It works on sorted arrays, strings and linked lists when moving a pointer lets you discard a part of the search space. It reduces O(n^2) to O(n).

### Deep dive
**Recognise it**: a sorted array and a target pair or triple; palindrome checks; "remove duplicates in place"; "container with most water"; merging two sorted lists; partitioning (move zeros, Dutch flag).

**Types**:
1. **Opposite ends**: left at start, right at end. Move based on a comparison.
2. **Same direction (fast and slow)**: one pointer reads, one writes. In-place filtering.
3. **Two arrays**: merge, intersection.

**Template**, container with most water:
```js
function maxArea(height) {
  let l = 0, r = height.length - 1, best = 0;
  while (l < r) {
    best = Math.max(best, Math.min(height[l], height[r]) * (r - l));
    // the shorter wall limits the area, so moving the taller one cannot help
    if (height[l] < height[r]) l++; else r--;
  }
  return best;
}
```

**3Sum**: sort, fix index i, then use two pointers on the rest to find pairs summing to `-nums[i]`. Skip duplicates for i, l and r. Time O(n^2), sort costs O(n log n).

The key is to be able to explain why moving a pointer is safe: you can prove that no better answer exists in the part you skip.

### Senior-level insight
- Sorting changes indexes. If the problem needs original indexes (like Two Sum), use a hash map.
- Handle duplicates carefully in 3Sum and 4Sum.
- For in-place work, state the invariants: "everything before `w` is kept".

### Follow-ups interviewers ask
- Why is 3Sum O(n^2) and not O(n^3)? (Inner two pointers are linear.)
- What if the array is not sorted? (Sort first or use a hash map.)
- How would you find a cycle in a list? (Fast and slow pointers.)

## What is the sliding window pattern, and how do you write the template? {mid}

### Short answer
Sliding window keeps a range `[left, right]` over an array or string and updates its state as the window moves, without recomputing from scratch. It fits "longest or shortest contiguous subarray or substring with a condition". The right pointer expands, the left pointer shrinks while the window is invalid.

### Deep dive
**Recognise it**: contiguous, substring, subarray, "at most k distinct", "longest without repeating", "minimum window containing", "max sum of size k". Usually all positive values or a character condition, so shrinking always changes the state in a known direction.

**Fixed size**: add the new element, remove the one leaving, update the answer.

**Variable size template**, longest substring without repeating characters:
```js
function lengthOfLongestSubstring(s) {
  const last = new Map(); // char -> last index
  let left = 0, best = 0;
  for (let right = 0; right < s.length; right++) {
    const ch = s[right];
    if (last.has(ch) && last.get(ch) >= left) left = last.get(ch) + 1;
    last.set(ch, right);
    best = Math.max(best, right - left + 1);
  }
  return best;
}
```
Time O(n), space O(min(n, alphabet)).

**General shape**:
```
for right in range:
    add arr[right] to state
    while state is invalid:
        remove arr[left] from state; left++
    update answer with window size
```
Each index enters and leaves once, so it is O(n) even with the inner `while`.

For "minimum window substring", keep a need-count map and a counter of how many characters are satisfied, shrink while the window is valid, and record the smallest.

### Senior-level insight
- Negative numbers break the shrink logic for sum problems. Use prefix sums and a hash map instead.
- Count "at most k" and subtract "at most k-1" to get "exactly k".
- State what the invariant is. It makes the code easier to get right.

### Follow-ups interviewers ask
- When does sliding window fail? (Negative numbers, non-monotonic conditions.)
- How to get "exactly k distinct"? (atMost(k) minus atMost(k-1).)
- Window versus two pointers? (Window cares about the range contents.)

## How do you recognise stack and monotonic stack problems? {mid}

### Short answer
Use a stack when the most recent unmatched item matters: brackets, nested structure, undo, expression evaluation. Use a monotonic stack when you need the next greater or smaller element, or span, for each item. Elements are popped as soon as they are resolved, so the total work is O(n).

### Deep dive
**Plain stack**:
- Valid parentheses: push opening brackets, on a closing bracket the top must match.
- Evaluate reverse Polish notation, decode strings (`3[a2[c]]`), simplify path.
- Min stack: keep a second stack with the current minimum, so `getMin` is O(1).

```js
function isValid(s) {
  const pairs = { ')': '(', ']': '[', '}': '{' };
  const st = [];
  for (const c of s) {
    if (c in pairs) { if (st.pop() !== pairs[c]) return false; }
    else st.push(c);
  }
  return st.length === 0;
}
```

**Monotonic stack**: keep indexes in a stack whose values stay in decreasing (or increasing) order. When a new value breaks the order, pop and resolve those items.

Daily temperatures (how many days until a warmer day):
```js
function dailyTemperatures(t) {
  const res = Array(t.length).fill(0), st = [];
  for (let i = 0; i < t.length; i++) {
    while (st.length && t[st.at(-1)] < t[i]) {
      const j = st.pop();
      res[j] = i - j;
    }
    st.push(i);
  }
  return res;
}
```

**Recognise**: "next greater element", "previous smaller", "days until", "largest rectangle in histogram", "trapping rain water" (also solvable with two pointers).

### Senior-level insight
- Decide if you store values or indexes. Indexes are usually better because you can compute distances.
- Choose strictly greater versus greater or equal carefully for duplicates.
- Largest rectangle in histogram: add a sentinel bar of height 0 at the end to flush the stack.

### Follow-ups interviewers ask
- Why is it O(n) with a loop inside a loop? (Each element is pushed and popped once.)
- Could you use recursion instead? (Yes, but stack depth risk.)
- How to handle a circular array? (Loop twice over indexes with modulo.)

## How do you apply binary search, including binary search on the answer? {senior}

### Short answer
Binary search halves the search space each step, so it needs a monotonic property: a condition that is false up to a point and true after it. It works on sorted arrays, but also on "answer ranges", where I search for the smallest value that makes a feasibility check pass. It runs in O(log n) steps times the cost of the check.

### Deep dive
**Classic template** (first index where condition is true, a lower bound):
```js
function lowerBound(a, target) {
  let lo = 0, hi = a.length; // search in [lo, hi)
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    if (a[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo; // first index with a[idx] >= target
}
```
Pick one style and use it always. The half-open `[lo, hi)` version avoids many off-by-one errors.

**Binary search on the answer**: when the problem asks for the minimum or maximum value of something, and you can write `canDo(x)` that is monotonic.

Koko eating bananas: find the smallest speed `k` so that all piles are eaten in `h` hours.
```js
function minEatingSpeed(piles, h) {
  let lo = 1, hi = Math.max(...piles);
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    const hours = piles.reduce((s, p) => s + Math.ceil(p / mid), 0);
    if (hours <= h) hi = mid; else lo = mid + 1;
  }
  return lo;
}
```
Time O(n log max).

**Recognise it**: sorted input, "minimum largest sum" (split array), "ship packages within D days", "capacity", "median of two sorted arrays", search in rotated array (decide which half is sorted).

### Senior-level insight
- Check the loop and boundaries with a two-element example.
- Use `lo + ((hi - lo) >> 1)` to avoid overflow in other languages. In JS numbers it is safe, but it is a good habit.
- Floating point answers use a fixed number of iterations instead of `lo < hi`.

### Follow-ups interviewers ask
- How do you search in a rotated sorted array? (Find the sorted half each step.)
- What if there are duplicates? (Worst case becomes O(n).)
- How would you find the square root? (Binary search on the answer.)

## How do you approach linked list problems? {mid}

### Short answer
Linked list problems are about careful pointer handling. I use a dummy head node to simplify edge cases, fast and slow pointers for cycles and middles, and in-place reversal. I draw the pointers on paper and update them in a safe order.

### Deep dive
**Core techniques**:
1. **Reverse a list** (iterative):
```js
function reverse(head) {
  let prev = null, cur = head;
  while (cur) {
    const next = cur.next; // save before overwrite
    cur.next = prev;
    prev = cur;
    cur = next;
  }
  return prev;
}
```
2. **Fast and slow pointers**: slow moves 1, fast moves 2. When fast reaches the end, slow is at the middle. If there is a cycle, they meet (Floyd). To find the cycle start, reset one pointer to the head and move both one step at a time until they meet.
3. **Dummy head**: `const dummy = { next: head }` so removing or inserting at the head needs no special case. Return `dummy.next`.
4. **Merge two sorted lists**: dummy plus tail pointer, pick the smaller node each time.
5. **Remove nth from end**: move fast n steps ahead, then move both until fast reaches the end.

**Harder ones**:
- Reorder list: find the middle, reverse the second half, interleave.
- LRU cache: a hash map plus a doubly linked list, giving O(1) get and put.
- Copy list with random pointer: map old to new nodes, or interleave copies.

**Recognise**: "in place", "O(1) space", "cycle", "middle", "kth from end", "merge".

### Senior-level insight
- Null checks: `fast && fast.next` in the loop condition.
- Never lose a reference: store `next` before changing a pointer.
- In real systems, linked lists are rare because of cache locality, except for LRU and queues with O(1) removal. Showing this awareness is good.

### Follow-ups interviewers ask
- Detect and find the start of a cycle? (Floyd's algorithm.)
- Reverse in groups of k? (Reverse segments, link them.)
- Why use a doubly linked list in an LRU cache? (O(1) removal of any node.)

## How do you solve tree problems with DFS and BFS? {mid}

### Short answer
Most tree problems are recursion: solve for the left subtree, solve for the right subtree, combine at the node. Use DFS (recursion or a stack) for depth, paths and validation, and BFS with a queue for level order and shortest depth. The base case is a null node.

### Deep dive
**DFS template** (max depth):
```js
function maxDepth(root) {
  if (!root) return 0;
  return 1 + Math.max(maxDepth(root.left), maxDepth(root.right));
}
```

**Think in two directions**:
- **Return values up** (bottom-up): height, diameter, balanced check. The function returns something about the subtree, and updates a global answer. Diameter: at each node, `left + right` height is a candidate.
- **Pass values down** (top-down): valid BST with `(node, min, max)` bounds, path sum with a remaining target.

```js
function isValidBST(node, lo = -Infinity, hi = Infinity) {
  if (!node) return true;
  if (node.val <= lo || node.val >= hi) return false;
  return isValidBST(node.left, lo, node.val) && isValidBST(node.right, node.val, hi);
}
```

**BFS template** (level order):
```js
function levelOrder(root) {
  const res = [];
  let q = root ? [root] : [];
  while (q.length) {
    res.push(q.map(n => n.val));
    q = q.flatMap(n => [n.left, n.right].filter(Boolean));
  }
  return res;
}
```
That is simple and fine for interviews. In a performance-sensitive case use an index pointer instead of `shift()`, which can be O(n).

**Other key ideas**: BST inorder traversal is sorted. Lowest common ancestor: if both values are on different sides, the current node is the LCA. Serialize and deserialize with preorder and null markers.

### Senior-level insight
- Recursion depth: a skewed tree with 10^5 nodes can overflow the JS call stack. Mention an iterative DFS with an explicit stack.
- State complexity: time O(n), space O(h), where h is the height (log n balanced, n skewed).
- Be clear about whether it is a binary tree or a BST. BST properties allow O(h) search.

### Follow-ups interviewers ask
- How do you do inorder traversal iteratively? (Stack, go left, pop, go right.)
- How do you find the LCA in a BST versus a binary tree? (Use ordering versus recurse.)
- How would you handle a very deep tree? (Iterative approach.)

## When do you use a heap or priority queue? {senior}

### Short answer
Use a heap when you repeatedly need the smallest or largest item from a changing set, or the top K items. Push and pop cost O(log n), and peek is O(1). Top K of n items with a heap of size K costs O(n log K), which beats sorting when K is small.

### Deep dive
**Recognise it**: "kth largest", "top k frequent", "merge k sorted lists", "median of a data stream", "task scheduler", "closest points to origin", "connect ropes with minimum cost", and as the engine in Dijkstra.

**JavaScript has no built-in heap**, so interviewers usually allow you to say "assume a MinHeap class", but know how to write one:
```js
class MinHeap {
  constructor(cmp = (a, b) => a - b) { this.h = []; this.cmp = cmp; }
  get size() { return this.h.length; }
  peek() { return this.h[0]; }
  push(v) {
    const h = this.h; h.push(v);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.cmp(h[i], h[p]) >= 0) break;
      [h[i], h[p]] = [h[p], h[i]]; i = p;
    }
  }
  pop() {
    const h = this.h, top = h[0], last = h.pop();
    if (h.length) {
      h[0] = last; let i = 0;
      for (;;) {
        let s = i, l = 2 * i + 1, r = l + 1;
        if (l < h.length && this.cmp(h[l], h[s]) < 0) s = l;
        if (r < h.length && this.cmp(h[r], h[s]) < 0) s = r;
        if (s === i) break;
        [h[i], h[s]] = [h[s], h[i]]; i = s;
      }
    }
    return top;
  }
}
```

**Top K largest**: keep a min-heap of size K. For each number, push it, and if size is more than K, pop the smallest. The heap ends with the K largest, and its top is the Kth largest.

**Running median**: a max-heap for the lower half and a min-heap for the upper half. Keep sizes balanced (differ by at most one). The median is the top of one heap or the average of both tops.

### Senior-level insight
- Quickselect finds the Kth element in O(n) average, but a heap works better for streams.
- Heap building from an array is O(n), not O(n log n).
- To update or delete a priority in the middle, either use lazy deletion (skip stale entries when popped) or an indexed heap.

### Follow-ups interviewers ask
- Heap versus sorting for top K? (O(n log k) and streaming versus O(n log n).)
- Why use two heaps for a median? (Fast access to the middle.)
- How do you merge k sorted lists? (Min-heap of the k current heads.)

## How do you recognise and write a backtracking solution? {senior}

### Short answer
Backtracking builds a solution step by step, tries each choice, recurses, and then undoes the choice (backtracks). It fits "generate all subsets, permutations, combinations, or valid configurations". Pruning invalid branches early is what keeps it practical. Typical cost is exponential, like O(2^n) or O(n!).

### Deep dive
**Recognise it**: "return all possible...", "find all combinations that sum to...", N-Queens, Sudoku, word search, palindrome partitioning, generate parentheses.

**Template**:
```
function backtrack(state):
    if state is a complete solution: record a copy; return
    for each choice available at this step:
        if choice is invalid: continue      // prune
        apply choice
        backtrack(next state)
        undo choice
```

**Subsets**:
```js
function subsets(nums) {
  const res = [], path = [];
  (function dfs(start) {
    res.push([...path]);            // copy, because path keeps changing
    for (let i = start; i < nums.length; i++) {
      path.push(nums[i]);
      dfs(i + 1);
      path.pop();                   // undo
    }
  })(0);
  return res;
}
```

**Combination sum** (reuse allowed): recurse with the same index `i`, stop when the remaining target is below 0. Sort first to break early.

**Duplicates**: sort, then skip `nums[i] === nums[i - 1]` when `i > start` at the same level.

**Permutations**: use a `used` array, or swap elements in place.

**Pruning examples**: in N-Queens keep sets for columns and diagonals, so each check is O(1). In Sudoku keep row, column and box sets.

### Senior-level insight
- Always push a copy of the path (`[...path]`), a very common bug.
- State the number of solutions to explain complexity: subsets 2^n, permutations n!.
- If you see overlapping subproblems (the same state reached many ways) and only need a count or best value, switch to DP.

### Follow-ups interviewers ask
- How would you avoid duplicate results? (Sort and skip equal values at the same depth.)
- Backtracking versus DP? (Enumerate all versus count or optimise with memoisation.)
- How to solve N-Queens efficiently? (Column and diagonal sets, or bit masks.)

## What is a trie, and when is it better than a hash map? {senior}

### Short answer
A trie (prefix tree) stores strings character by character, so words sharing a prefix share nodes. It gives insert and search in O(L), where L is the word length, and it supports prefix queries that a hash map cannot do efficiently. Use it for autocomplete, prefix search, and word search on grids.

### Deep dive
**Recognise it**: "starts with", "autocomplete", "dictionary of words", "word search II" (many words on a board), longest common prefix, replace words with roots.

**Implementation**:
```js
class Trie {
  constructor() { this.root = {}; }
  insert(word) {
    let node = this.root;
    for (const ch of word) node = node[ch] ??= {};
    node.end = true;
  }
  #walk(s) {
    let node = this.root;
    for (const ch of s) { node = node[ch]; if (!node) return null; }
    return node;
  }
  search(word) { return !!this.#walk(word)?.end; }
  startsWith(prefix) { return this.#walk(prefix) !== null; }
}
```
Here nodes are plain objects keyed by character, and `end` marks a full word. Using a `Map` per node avoids key clashes with `end`, or use a separate `isEnd` field.

**Why not a hash set?** A set answers "is this exact word present" in O(L) as well, but "does any word start with this prefix" would need scanning all words. A trie answers it in O(prefix length).

**Word Search II**: build a trie of all words, then DFS on the grid while walking the trie. If the current path is not a prefix of any word, stop immediately. This prunes far better than searching each word separately.

**Memory**: tries can be large (up to 26 children per node for lowercase letters). Use maps for sparse nodes, or compress paths (radix tree).

### Senior-level insight
- Tries trade memory for prefix speed. For a few thousand words a sorted array plus binary search can be enough.
- In production autocomplete, you also need ranking, so nodes store top suggestions or counts.
- Mention a binary trie for XOR problems (max XOR pair).

### Follow-ups interviewers ask
- How do you delete a word? (Unmark the end, prune empty nodes.)
- Complexity of insert and search? (O(L) each, O(total characters) space.)
- How would you build autocomplete with ranking? (Store counts and top K per node.)

## How do you solve graph problems with BFS, DFS, topological sort and union-find? {senior}

### Short answer
First I model the problem as a graph: nodes, edges, directed or not, and how I store it (adjacency list). Then I choose: BFS for shortest path in unweighted graphs, DFS for connectivity and cycles, topological sort for dependencies, and union-find for dynamic connectivity. All run in about O(V + E).

### Deep dive
**Grid as a graph**: number of islands. Each cell is a node, and edges go to four neighbours.
```js
function numIslands(grid) {
  const R = grid.length, C = grid[0].length;
  let count = 0;
  const dfs = (r, c) => {
    if (r < 0 || c < 0 || r >= R || c >= C || grid[r][c] !== '1') return;
    grid[r][c] = '0'; // mark visited
    dfs(r + 1, c); dfs(r - 1, c); dfs(r, c + 1); dfs(r, c - 1);
  };
  for (let r = 0; r < R; r++)
    for (let c = 0; c < C; c++)
      if (grid[r][c] === '1') { count++; dfs(r, c); }
  return count;
}
```

**BFS shortest path**: queue plus visited set. Mark visited when you enqueue, not when you dequeue, to avoid duplicates. Multi-source BFS (rotting oranges) starts with all sources in the queue.

**Topological sort (Kahn's algorithm)**: compute in-degrees, start with nodes of in-degree 0, pop one, reduce neighbours' in-degree, push new zeros. If the output has fewer nodes than the graph, there is a cycle. Course schedule is this.

**Union-find (DSU)**: `find` with path compression and `union` by rank give near O(1) per operation.
```js
const parent = Array.from({ length: n }, (_, i) => i);
const find = x => parent[x] === x ? x : (parent[x] = find(parent[x]));
const union = (a, b) => { const ra = find(a), rb = find(b); if (ra === rb) return false; parent[ra] = rb; return true; };
```
Use it for number of components, redundant connection (an edge whose union returns false closes a cycle), and Kruskal's minimum spanning tree.

**Cycle detection**: undirected, DFS with parent or union-find. Directed, DFS with three colours (unvisited, in stack, done).

### Senior-level insight
- Always handle disconnected graphs: loop over all nodes.
- Recursive DFS on a huge grid can overflow the stack. Use an explicit stack.
- Clone graph, word ladder and alien dictionary are common variants: model first, then pick the algorithm.

### Follow-ups interviewers ask
- BFS versus DFS for shortest path? (BFS for unweighted.)
- How do you detect a cycle in a directed graph? (Colours or Kahn's.)
- What is union by rank and path compression? (Keeps trees flat.)

## How does Dijkstra's algorithm work, and when do you use it? {senior}

### Short answer
Dijkstra finds the shortest path from one source to all nodes in a graph with non-negative edge weights. It repeatedly takes the unvisited node with the smallest known distance from a min-heap, and relaxes its edges. With a heap it runs in O((V + E) log V).

### Deep dive
**Recognise it**: weighted graph, "minimum cost", "shortest time", "network delay time", "cheapest flights within k stops" (a variation), "path with minimum effort".

**Why it works**: with non-negative weights, the node with the smallest tentative distance cannot be improved by any other path, because any other path must go through nodes that are already farther away.

**Template** (using the `MinHeap` from the heap question, with `[distance, node]` pairs):
```js
function networkDelayTime(times, n, k) {
  const g = Array.from({ length: n + 1 }, () => []);
  for (const [u, v, w] of times) g[u].push([v, w]);
  const dist = Array(n + 1).fill(Infinity);
  dist[k] = 0;
  const pq = new MinHeap((a, b) => a[0] - b[0]);
  pq.push([0, k]);
  while (pq.size) {
    const [d, u] = pq.pop();
    if (d > dist[u]) continue;          // stale entry
    for (const [v, w] of g[u]) {
      if (d + w < dist[v]) { dist[v] = d + w; pq.push([dist[v], v]); }
    }
  }
  const worst = Math.max(...dist.slice(1));
  return worst === Infinity ? -1 : worst;
}
```

**Other advanced graph algorithms**:
- **Bellman-Ford**: handles negative edges, O(V*E). Cheapest flights within k stops uses k+1 rounds of relaxation.
- **Floyd-Warshall**: all pairs, O(V^3).
- **Prim and Kruskal**: minimum spanning tree. Kruskal sorts edges and uses union-find.
- **0-1 BFS**: edges with weight 0 or 1, using a deque.
- **A\***: Dijkstra with a heuristic for a target.

### Senior-level insight
- Negative weights break Dijkstra. Say so right away.
- The "stale entry" check is how you avoid a decrease-key operation with a plain heap.
- If all weights are equal, plain BFS is enough and simpler.

### Follow-ups interviewers ask
- Why does it fail with negative edges? (A later negative edge can improve a finalised node.)
- How would you return the path itself? (Keep a `prev` array.)
- Dijkstra versus A*? (Heuristic guides search to the goal.)

## How do you recognise and solve 1-D and 2-D dynamic programming problems? {senior}

### Short answer
Dynamic programming applies when a problem has overlapping subproblems and optimal substructure. I define the state, write the recurrence, set the base cases, and choose top-down memoisation or bottom-up tabulation. Then I reduce space if only the previous row or values are needed.

### Deep dive
**Recognise it**: "number of ways", "minimum or maximum cost", "can you reach", "longest ...", where a brute force recursion repeats the same calls.

**Framework**:
1. **State**: what do I need to know to solve the rest? `dp[i]` = best answer for the first i items.
2. **Recurrence**: how does it follow from smaller states?
3. **Base cases** and **order** of computation.
4. **Answer**: which cell holds it.
5. **Optimise space**.

**1-D example**, house robber: `dp[i] = max(dp[i-1], dp[i-2] + nums[i])`.
```js
function rob(nums) {
  let prev2 = 0, prev1 = 0;
  for (const n of nums) {
    [prev2, prev1] = [prev1, Math.max(prev1, prev2 + n)];
  }
  return prev1; // O(n) time, O(1) space
}
```
Others: climbing stairs, coin change (`dp[a] = min(dp[a - c] + 1)`), longest increasing subsequence (O(n^2), or O(n log n) with binary search), word break, decode ways.

**2-D example**, longest common subsequence of strings a and b:
```js
function lcs(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return dp[a.length][b.length];
}
```
Others: edit distance, unique paths on a grid, 0/1 knapsack, partition equal subset sum, interleaving strings. Time O(n*m), and space can drop to O(m) by keeping two rows.

**Top-down**: write the recursion first, then add a memo (`Map` or array). It is easier to get right and only computes needed states.

### Senior-level insight
- Start with the recursion and say the brute force complexity. Then show memoisation. It makes the logic clear to the interviewer.
- Knapsack-style loops: iterate capacity backward for 0/1 (each item once), forward for unbounded (reuse allowed).
- Deep recursion in memoised code may hit stack limits. Switch to bottom-up if needed.

### Follow-ups interviewers ask
- Top-down versus bottom-up? (Ease versus speed and stack safety.)
- How do you reconstruct the actual solution? (Store choices or walk back through the table.)
- How do you reduce the space of a 2-D DP? (Keep only the previous row.)

## When does a greedy approach work, and how do you handle interval problems? {senior}

### Short answer
Greedy makes the best local choice at each step and never reconsiders, and it works only when that choice provably leads to a global optimum. Interval problems are the most common home for it: sort by start or end, then sweep once. I justify greedy with an exchange argument or a counterexample check.

### Deep dive
**Greedy recognition**: "minimum number of...", "maximum number of non-overlapping...", scheduling, jump game, gas station, partition labels, assigning cookies. If a small counterexample breaks greedy (like coin change with weird coins), use DP.

**Jump game**: keep the farthest reachable index.
```js
function canJump(nums) {
  let far = 0;
  for (let i = 0; i < nums.length; i++) {
    if (i > far) return false;
    far = Math.max(far, i + nums[i]);
  }
  return true;
}
```

**Intervals**: usually sort first (O(n log n)).
- **Merge intervals**: sort by start. If the current start is at most the last merged end, extend the end. Otherwise push a new interval.
```js
function merge(intervals) {
  intervals.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of intervals) {
    if (out.length && s <= out.at(-1)[1]) out.at(-1)[1] = Math.max(out.at(-1)[1], e);
    else out.push([s, e]);
  }
  return out;
}
```
- **Non-overlapping intervals (minimum removals)**: sort by end time, and keep the interval that ends earliest, since it leaves the most room. This is the classic activity selection.
- **Meeting rooms II**: sort start times and end times separately and sweep, or use a min-heap of end times. The answer is the maximum overlap.
- **Insert interval**: add intervals before, merge overlapping, add intervals after.

### Senior-level insight
- Pick the sort key carefully: start for merging, end for maximum selection.
- Decide how touching intervals `[1,2]` and `[2,3]` are treated, and ask.
- Proof matters: say "if an optimal solution did not pick the earliest-ending interval, swapping it in does not make it worse".

### Follow-ups interviewers ask
- Why is sorting by end time right for activity selection? (Leaves most room.)
- Greedy versus DP? (Greedy needs the greedy-choice property.)
- How would you handle streaming intervals? (Balanced tree or sweep line.)

## What math, geometry and bit manipulation tricks should you know for interviews? {senior}

### Short answer
For math and geometry, I use properties like modular arithmetic, GCD, fast exponentiation, and in-place matrix transforms. For bit manipulation, I use XOR (a ^ a = 0), `n & (n - 1)` to clear the lowest set bit, and shifts. These often give O(1) space solutions.

### Deep dive
**Bit tricks** (JavaScript bitwise operators work on 32-bit signed integers):
- XOR cancels equal numbers. **Single number**: XOR all items and the unpaired one remains.
```js
const singleNumber = nums => nums.reduce((a, b) => a ^ b, 0);
```
- **Count set bits**: `n & (n - 1)` removes the lowest set bit.
```js
function popcount(n) { let c = 0; while (n) { n &= n - 1; c++; } return c; }
```
- Power of two: `n > 0 && (n & (n - 1)) === 0`.
- Check bit i: `(n >> i) & 1`. Set: `n | (1 << i)`. Clear: `n & ~(1 << i)`.
- Missing number: XOR indexes with values. Subsets with bitmasks: loop `mask` from 0 to `2^n - 1`.
- Use `>>>` for unsigned shift when reversing bits. Numbers above 2^31 need `BigInt`.

**Math**:
- **GCD**: `const gcd = (a, b) => b ? gcd(b, a % b) : a;`
- **Fast power** (x^n in O(log n)): square the base and halve the exponent.
```js
function myPow(x, n) {
  if (n < 0) { x = 1 / x; n = -n; }
  let r = 1;
  while (n) { if (n & 1) r *= x; x *= x; n = Math.floor(n / 2); }
  return r;
}
```
- Sieve of Eratosthenes for primes up to n in O(n log log n).
- Mod arithmetic: `(a * b) % m` can overflow past 2^53 in JS. Use `BigInt` for large mod products.
- Happy number, Pow, Reverse integer (watch overflow), Plus one.

**Matrix and geometry**:
- **Rotate image** 90 degrees clockwise in place: transpose, then reverse each row.
- **Spiral matrix**: keep four boundaries (top, bottom, left, right) and shrink them.
- **Set matrix zeroes** in O(1) space: use the first row and column as markers.
- Points: use integer cross products to avoid floating-point errors. Squared distance avoids `sqrt`.

### Senior-level insight
- JS numbers are 64-bit floats, so integers are exact only up to 2^53 - 1. Bitwise operators silently truncate to 32 bits.
- Do not use bit tricks where clarity matters more, unless the question asks for it.
- Always list overflow and negative number cases.

### Follow-ups interviewers ask
- How to find two numbers that appear once when others appear twice? (XOR all, split by a set bit.)
- How to swap two numbers without a temp? (XOR swap, though not recommended.)
- How would you compute the nth Fibonacci in O(log n)? (Matrix exponentiation.)
