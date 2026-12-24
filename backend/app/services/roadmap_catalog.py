from typing import Dict, List, Any
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.roadmap import Roadmap, RoadmapTopic

ROADMAP_CATALOG: List[Dict[str, Any]] = [
    {
        "title": "AI Systems & GenAI Engineer",
        "slug": "ai-systems",
        "description": "End-to-end AI engineering: math & deep learning foundations, RAG & vector search, LangGraph agents, and production LLM serving.",
        "category": "Artificial Intelligence",
        "icon": "psychology",
        "color": "#8083ff",
        "topics": [
            # Domain 1: Foundations & Math
            {
                "title": "Python Async, Typing & Numerical Computing",
                "category": "Foundations & Math",
                "description": "Asyncio concurrency, Pydantic validation, NumPy broadcasting, and vectorized tensor operations.",
                "estimated_hours": 4.0,
            },
            {
                "title": "Linear Algebra, Matrix Calculus & Gradients",
                "category": "Foundations & Math",
                "description": "Eigenvalues, SVD, dot-product attention math, Jacobians, and chain rule backpropagation.",
                "estimated_hours": 5.0,
            },
            {
                "title": "Probability, Information Theory & Loss Functions",
                "category": "Foundations & Math",
                "description": "Cross-entropy, KL divergence, softmax temperature scaling, and maximum likelihood estimation.",
                "estimated_hours": 4.0,
            },
            {
                "title": "PyTorch & Automatic Differentiation",
                "category": "Foundations & Math",
                "description": "Autograd computation graphs, custom nn.Module layers, DataLoaders, and mixed-precision training.",
                "estimated_hours": 6.0,
            },
            # Domain 2: Deep Learning & Transformers
            {
                "title": "Attention Mechanism & Transformer Architecture",
                "category": "Deep Learning & Transformers",
                "description": "Scaled dot-product self-attention, multi-head attention, positional encodings (RoPE), and layer norm.",
                "estimated_hours": 6.0,
            },
            {
                "title": "Tokenization, Context Windows & Pre-training",
                "category": "Deep Learning & Transformers",
                "description": "BPE/SentencePiece tokenizers, causal language modeling, scaling laws, and context-length trade-offs.",
                "estimated_hours": 4.0,
            },
            {
                "title": "Fine-Tuning: SFT, LoRA, QLoRA & DPO",
                "category": "Deep Learning & Transformers",
                "description": "Parameter-efficient fine-tuning (PEFT), low-rank adaptation, 4-bit quantization, and alignment.",
                "estimated_hours": 6.0,
            },
            # Domain 3: RAG & Vector Search
            {
                "title": "Document Ingestion & Page-Aware Chunking",
                "category": "RAG & Vector Search",
                "description": "PDF/Markdown extraction, semantic & overlapping chunking, metadata preservation, and deduplication.",
                "estimated_hours": 4.0,
            },
            {
                "title": "Vector Embeddings & Metric Spaces",
                "category": "RAG & Vector Search",
                "description": "Bi-encoder embeddings, cosine vs L2/inner-product similarity, and dimensionality reduction.",
                "estimated_hours": 4.0,
            },
            {
                "title": "HNSW Graph Indexing vs IVFFlat",
                "category": "RAG & Vector Search",
                "description": "pgvector & ANN index structures, ef_search/m tuning, and recall vs p99 latency trade-offs.",
                "estimated_hours": 6.0,
            },
            {
                "title": "Hybrid Retrieval (Dense + BM25) & Re-ranking",
                "category": "RAG & Vector Search",
                "description": "Reciprocal Rank Fusion (RRF), cross-encoder re-rankers, query expansion, and citation grounding.",
                "estimated_hours": 5.0,
            },
            {
                "title": "RAG Evaluation: Faithfulness & Recall@K",
                "category": "RAG & Vector Search",
                "description": "Measuring context precision/recall, hallucination detection, and golden evaluation datasets.",
                "estimated_hours": 4.0,
            },
            # Domain 4: AI Agents & Orchestration
            {
                "title": "Structured Outputs & Function/Tool Calling",
                "category": "AI Agents & Orchestration",
                "description": "Strict JSON/Pydantic tool schemas, deterministic argument validation, and retry strategies.",
                "estimated_hours": 4.0,
            },
            {
                "title": "Stateful Agent Workflows with LangGraph",
                "category": "AI Agents & Orchestration",
                "description": "Typed graph state, conditional routing, human-in-the-loop confirmation, and error boundaries.",
                "estimated_hours": 6.0,
            },
            {
                "title": "Graph Neural Networks & PageRank Ingestion",
                "category": "AI Agents & Orchestration",
                "description": "Graph-based knowledge representations, message passing, and GraphRAG retrieval patterns.",
                "estimated_hours": 6.0,
            },
            {
                "title": "Agent Security, Prompt Injection & Evals",
                "category": "AI Agents & Orchestration",
                "description": "Untrusted input isolation, user-scoped tool authorization, and automated behavioral eval suites.",
                "estimated_hours": 5.0,
            },
            # Domain 5: LLM Inference & MLOps
            {
                "title": "LLM Inference Quantization & PagedAttention",
                "category": "LLM Inference & MLOps",
                "description": "KV-cache memory bottlenecks, FlashAttention, AWQ/GPTQ quantization, and vLLM continuous batching.",
                "estimated_hours": 5.0,
            },
            {
                "title": "Production AI Cost, Rate Limits & Observability",
                "category": "LLM Inference & MLOps",
                "description": "Token budgeting, streaming SSE, per-user rate limiting, fallback providers, and latency tracing.",
                "estimated_hours": 4.0,
            },
        ],
    },
    {
        "title": "DSA Masterclass",
        "slug": "dsa",
        "description": "Complete domain-by-domain data structures and algorithms curriculum for top technical coding interviews.",
        "category": "Computer Science",
        "icon": "code",
        "color": "#4edea3",
        "topics": [
            # Domain 1: Arrays, Hashing & Two Pointers
            {
                "title": "Arrays, Hashing & Prefix Sums",
                "category": "Arrays & Hashing",
                "description": "Frequency maps, O(1) lookup trade-offs, prefix/suffix products, and subarray sum patterns.",
                "estimated_hours": 4.0,
            },
            {
                "title": "Two Pointers & In-Place Partitioning",
                "category": "Arrays & Hashing",
                "description": "Sorted pair search, 3Sum, Dutch National Flag partitioning, and trapping rain water.",
                "estimated_hours": 4.0,
            },
            {
                "title": "Sliding Window (Fixed & Variable)",
                "category": "Arrays & Hashing",
                "description": "Longest substring without repeats, minimum window substring, and character frequency windows.",
                "estimated_hours": 5.0,
            },
            # Domain 2: Stacks, Queues & Linked Lists
            {
                "title": "Monotonic Deque & Sliding Window Maximum",
                "category": "Stacks & Queues",
                "description": "Monotonic increasing/decreasing stacks, next greater element, and largest rectangle in histogram.",
                "estimated_hours": 4.0,
            },
            {
                "title": "Linked Lists, Cycle Detection & LRU Cache",
                "category": "Linked Lists",
                "description": "In-place reversal, Floyd's tortoise & hare, merge k sorted lists, and doubly linked list + HashMap.",
                "estimated_hours": 5.0,
            },
            # Domain 3: Binary Search & Intervals
            {
                "title": "Binary Search on Index & Answer Space",
                "category": "Binary Search",
                "description": "Lower/upper bounds, rotated sorted arrays, and parametric search on monotonic predicates.",
                "estimated_hours": 4.0,
            },
            {
                "title": "Intervals, Sweep Line & Greedy Merging",
                "category": "Intervals & Greedy",
                "description": "Merge intervals, meeting rooms II, non-overlapping intervals, and greedy exchange arguments.",
                "estimated_hours": 4.0,
            },
            # Domain 4: Trees, Tries & Heaps
            {
                "title": "Binary Trees, DFS/BFS & LCA",
                "category": "Trees & Tries",
                "description": "Pre/in/post-order recursion, level-order BFS, diameter, max path sum, and lowest common ancestor.",
                "estimated_hours": 6.0,
            },
            {
                "title": "Tries (Prefix Trees) & Autocomplete",
                "category": "Trees & Tries",
                "description": "Character trie nodes, wildcard search, and word search II with backtracking.",
                "estimated_hours": 3.0,
            },
            {
                "title": "Heaps / Priority Queues & Top-K Patterns",
                "category": "Heaps & Priority Queues",
                "description": "Min/max heaps, two-heap median finder, task scheduler, and k-way merge.",
                "estimated_hours": 4.0,
            },
            # Domain 5: Graphs
            {
                "title": "Graph BFS/DFS, Grids & Union-Find (DSU)",
                "category": "Graphs",
                "description": "Connected components, flood fill, bipartite check, path compression, and union by rank.",
                "estimated_hours": 5.0,
            },
            {
                "title": "Topological Sort & Kahn's Algorithm",
                "category": "Graphs",
                "description": "DAG ordering, in-degree BFS cycle detection, and dependency scheduling problems.",
                "estimated_hours": 3.0,
            },
            {
                "title": "Shortest Paths: Dijkstra, Bellman-Ford & MST",
                "category": "Graphs",
                "description": "Weighted graph traversal, priority-queue relaxation, negative cycles, and Kruskal/Prim MST.",
                "estimated_hours": 5.0,
            },
            # Domain 6: Backtracking & Dynamic Programming
            {
                "title": "Backtracking, Subsets & Permutations",
                "category": "Backtracking",
                "description": "Decision trees, pruning, N-Queens, combination sum, and constraint satisfaction.",
                "estimated_hours": 5.0,
            },
            {
                "title": "1D & 2D Dynamic Programming Patterns",
                "category": "Dynamic Programming",
                "description": "0/1 & unbounded knapsack, LCS, edit distance, state transitions, and space optimization.",
                "estimated_hours": 7.0,
            },
            {
                "title": "Dynamic Programming on Trees & DAGs",
                "category": "Dynamic Programming",
                "description": "Tree DP memoization, rerooting, House Robber III, and longest increasing path in a matrix.",
                "estimated_hours": 6.0,
            },
        ],
    },
    {
        "title": "Backend & System Design",
        "slug": "system-design",
        "description": "Scalable backend engineering: networking, databases, caching, distributed consensus, and fault-tolerant architectures.",
        "category": "Architecture",
        "icon": "account_tree",
        "color": "#93ccff",
        "topics": [
            # Domain 1: Networking & APIs
            {
                "title": "HTTP/2, REST, gRPC & WebSockets/SSE",
                "category": "Networking & APIs",
                "description": "Protocol trade-offs, connection multiplexing, streaming responses, and contract design.",
                "estimated_hours": 4.0,
            },
            {
                "title": "API Gateways, Rate Limiting & Idempotency",
                "category": "Networking & APIs",
                "description": "Token bucket & sliding window limiters, idempotency keys, circuit breakers, and retries.",
                "estimated_hours": 4.0,
            },
            # Domain 2: Databases & Storage
            {
                "title": "Relational Modeling, B-Tree Indexes & Query Plans",
                "category": "Databases & Storage",
                "description": "Composite indexes, EXPLAIN ANALYZE, N+1 query elimination, and connection pooling.",
                "estimated_hours": 5.0,
            },
            {
                "title": "ACID Transactions, Isolation Levels & MVCC",
                "category": "Databases & Storage",
                "description": "Read committed vs serializable, dirty/phantom reads, row-level locks, and deadlock avoidance.",
                "estimated_hours": 5.0,
            },
            {
                "title": "LSM-Trees, Sharding & Read/Write Replication",
                "category": "Databases & Storage",
                "description": "Write-heavy storage engines, consistent hashing, replication lag, and partition keys.",
                "estimated_hours": 6.0,
            },
            # Domain 3: Caching & Messaging
            {
                "title": "Redis Caching Strategies & Eviction Policies",
                "category": "Caching & Messaging",
                "description": "Cache-aside, write-through, cache stampede prevention, TTL jitter, and LRU/LFU.",
                "estimated_hours": 4.0,
            },
            {
                "title": "Event Streaming & Message Queues (Kafka)",
                "category": "Caching & Messaging",
                "description": "Partitions, consumer groups, at-least-once delivery, dead-letter queues, and backpressure.",
                "estimated_hours": 5.0,
            },
            # Domain 4: Distributed Systems & Reliability
            {
                "title": "Load Balancing, CDNs & Consistent Hashing",
                "category": "Distributed Systems",
                "description": "L4 vs L7 load balancers, virtual nodes, edge caching, and geo-routing.",
                "estimated_hours": 4.0,
            },
            {
                "title": "CAP Theorem, Consensus (Raft) & Distributed Locks",
                "category": "Distributed Systems",
                "description": "Leader election, quorum reads/writes, fencing tokens, and split-brain prevention.",
                "estimated_hours": 6.0,
            },
            {
                "title": "Observability: Structured Logs, Metrics & Tracing",
                "category": "Reliability & Operations",
                "description": "OpenTelemetry traces, p95/p99 SLIs/SLOs, alerting, and graceful degradation.",
                "estimated_hours": 4.0,
            },
        ],
    },
    {
        "title": "Full-Stack Web Engineering",
        "slug": "fullstack-web",
        "description": "Modern production web development: TypeScript, React/Next.js, FastAPI backends, auth security, and cloud deployment.",
        "category": "Full-Stack",
        "icon": "layers",
        "color": "#f59e0b",
        "topics": [
            # Domain 1: Frontend Architecture
            {
                "title": "TypeScript Type Systems & Async Patterns",
                "category": "Frontend Architecture",
                "description": "Discriminated unions, generics, type narrowing, AbortController, and error boundaries.",
                "estimated_hours": 4.0,
            },
            {
                "title": "React Rendering, Hooks & State Management",
                "category": "Frontend Architecture",
                "description": "Reconciliation, memoization, custom hooks, optimistic UI updates, and avoiding stale closures.",
                "estimated_hours": 5.0,
            },
            {
                "title": "Next.js App Router, SSR & Performance",
                "category": "Frontend Architecture",
                "description": "Server vs client components, route caching, code splitting, and Core Web Vitals.",
                "estimated_hours": 5.0,
            },
            {
                "title": "Responsive UI, Accessibility (a11y) & Design Systems",
                "category": "Frontend Architecture",
                "description": "Tailwind CSS tokens, dark/light theming, keyboard navigation, and ARIA semantics.",
                "estimated_hours": 4.0,
            },
            # Domain 2: Backend & Security
            {
                "title": "FastAPI / REST Services, Schemas & Migrations",
                "category": "Backend & Data",
                "description": "Dependency injection, Pydantic validation, SQLAlchemy async sessions, and Alembic migrations.",
                "estimated_hours": 5.0,
            },
            {
                "title": "Authentication, JWT/Cookies & RBAC Isolation",
                "category": "Security & Auth",
                "description": "Argon2/bcrypt hashing, HttpOnly cookies, CSRF/CORS hardening, and strict ownership checks.",
                "estimated_hours": 5.0,
            },
            # Domain 3: Testing & Deployment
            {
                "title": "Automated Testing (Pytest, Playwright & CI)",
                "category": "Testing & DevOps",
                "description": "Hermetic API tests, mocking external providers, E2E user flows, and GitHub Actions CI.",
                "estimated_hours": 5.0,
            },
            {
                "title": "Docker, Environment Management & Cloud Deployment",
                "category": "Testing & DevOps",
                "description": "Multi-stage containers, reverse proxies, health checks, and zero-downtime rollouts.",
                "estimated_hours": 4.0,
            },
        ],
    },
]


_synced_bind_ids: set[int] = set()


async def ensure_roadmap_catalog(db: AsyncSession, force: bool = False) -> None:
    """
    Idempotently seeds or enriches the standard domain-wise & topic-wise roadmaps
    without deleting or overwriting any existing user progress or task links.
    """
    bind = db.get_bind() if hasattr(db, "get_bind") else getattr(db, "bind", None)
    bind_key = id(bind) if bind is not None else 0
    if not force and bind_key in _synced_bind_ids:
        return
    existing_rms = (await db.execute(select(Roadmap))).scalars().all()
    rm_by_slug = {rm.slug: rm for rm in existing_rms}
    changed = False

    for rm_def in ROADMAP_CATALOG:
        rm = rm_by_slug.get(rm_def["slug"])
        if not rm:
            rm = Roadmap(
                title=rm_def["title"],
                slug=rm_def["slug"],
                description=rm_def["description"],
                category=rm_def["category"],
                icon=rm_def["icon"],
                color=rm_def["color"],
            )
            db.add(rm)
            await db.flush()
            rm_by_slug[rm.slug] = rm
            changed = True
        else:
            if not rm.description:
                rm.description = rm_def["description"]
                changed = True

        existing_topics = (
            await db.execute(select(RoadmapTopic).where(RoadmapTopic.roadmap_id == rm.id))
        ).scalars().all()
        topic_by_title = {t.title.strip().lower(): t for t in existing_topics}

        for idx, t_def in enumerate(rm_def["topics"], start=1):
            key = t_def["title"].strip().lower()
            existing_t = topic_by_title.get(key)
            if not existing_t:
                db.add(
                    RoadmapTopic(
                        roadmap_id=rm.id,
                        title=t_def["title"],
                        category=t_def["category"],
                        description=t_def["description"],
                        order_index=idx,
                        status="not_started",
                        mastery_percentage=0,
                        estimated_hours=t_def["estimated_hours"],
                    )
                )
                changed = True
            else:
                # Enrich missing description/order/category without touching user progress
                if not existing_t.description:
                    existing_t.description = t_def["description"]
                    changed = True
                if existing_t.category != t_def["category"]:
                    existing_t.category = t_def["category"]
                    changed = True
                if existing_t.order_index != idx:
                    existing_t.order_index = idx
                    changed = True

    if changed:
        await db.commit()
    if bind_key:
        _synced_bind_ids.add(bind_key)
