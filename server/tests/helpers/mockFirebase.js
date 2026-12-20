import { __setFirebaseTestOverrides } from "../../config/firebaseAdmin.js";

export function createMockFirestore() {
  const collections = new Map();
  let autoIdCounter = 1;

  const getColMap = (name) => {
    if (!collections.has(name)) {
      collections.set(name, new Map());
    }
    return collections.get(name);
  };

  const applyValue = (existingVal, newVal) => {
    if (newVal && typeof newVal === "object") {
      const ctorName = newVal.constructor?.name;
      if (newVal.__op === "serverTimestamp" || ctorName === "ServerTimestampTransform") {
        return new Date();
      }
      if (newVal.__op === "arrayUnion" || ctorName === "ArrayUnionTransform") {
        const arr = Array.isArray(existingVal) ? [...existingVal] : [];
        const elems = newVal.elements || [];
        for (const item of elems) {
          if (!arr.includes(item)) arr.push(item);
        }
        return arr;
      }
      if (newVal.__op === "arrayRemove" || ctorName === "ArrayRemoveTransform") {
        const arr = Array.isArray(existingVal) ? existingVal : [];
        const elems = newVal.elements || [];
        return arr.filter((item) => !elems.includes(item));
      }
    }
    return newVal;
  };

  const setNested = (target, path, val) => {
    const parts = path.split(".");
    let cur = target;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") {
        cur[parts[i]] = {};
      }
      cur = cur[parts[i]];
    }
    const last = parts[parts.length - 1];
    cur[last] = applyValue(cur[last], val);
  };

  const getNested = (obj, path) =>
    path.split(".").reduce((acc, k) => (acc ? acc[k] : undefined), obj);

  const makeSnap = (colName, id, data) => ({
    id,
    exists: data !== undefined,
    ref: makeDocRef(colName, id),
    data: () => (data ? structuredClone(data) : undefined),
  });

  const makeDocRef = (colName, id) => ({
    id,
    get: async () => makeSnap(colName, id, getColMap(colName).get(id)),
    set: async (data, opts = {}) => {
      const col = getColMap(colName);
      const existing = opts.merge ? structuredClone(col.get(id) || {}) : {};
      const next = { ...existing };
      for (const [k, v] of Object.entries(data)) {
        next[k] = applyValue(next[k], v);
      }
      col.set(id, next);
    },
    update: async (updates) => {
      const col = getColMap(colName);
      const existing = structuredClone(col.get(id) || {});
      for (const [k, v] of Object.entries(updates)) {
        if (k.includes(".")) {
          setNested(existing, k, v);
        } else {
          existing[k] = applyValue(existing[k], v);
        }
      }
      col.set(id, existing);
    },
    delete: async () => {
      getColMap(colName).delete(id);
    },
  });

  const makeQuery = (colName, filters = [], orderBys = [], limitVal = null) => ({
    where: (field, op, value) =>
      makeQuery(colName, [...filters, { field, op, value }], orderBys, limitVal),
    orderBy: (field, dir = "asc") =>
      makeQuery(colName, filters, [...orderBys, { field, dir }], limitVal),
    limit: (n) => makeQuery(colName, filters, orderBys, n),
    get: async () => {
      const col = getColMap(colName);
      let docs = Array.from(col.entries())
        .filter(([, data]) =>
          filters.every(({ field, op, value }) => {
            const actual = getNested(data, field);
            if (op === "==") return actual === value;
            if (op === "array-contains") return Array.isArray(actual) && actual.includes(value);
            return true;
          })
        )
        .map(([id, data]) => makeSnap(colName, id, data));

      if (orderBys.length > 0) {
        const { field, dir } = orderBys[0];
        docs.sort((a, b) => {
          const av = a.data()[field];
          const bv = b.data()[field];
          const at = av instanceof Date ? av.getTime() : String(av || "");
          const bt = bv instanceof Date ? bv.getTime() : String(bv || "");
          if (at < bt) return dir === "desc" ? 1 : -1;
          if (at > bt) return dir === "desc" ? -1 : 1;
          return 0;
        });
      }

      if (limitVal !== null) {
        docs = docs.slice(0, limitVal);
      }

      return {
        docs,
        empty: docs.length === 0,
        size: docs.length,
      };
    },
  });

  return {
    collection: (colName) => ({
      doc: (id) => makeDocRef(colName, id || `doc_${autoIdCounter++}`),
      add: async (data) => {
        const id = `doc_${autoIdCounter++}`;
        const ref = makeDocRef(colName, id);
        await ref.set(data);
        return ref;
      },
      where: (field, op, value) => makeQuery(colName, [{ field, op, value }]),
      orderBy: (field, dir) => makeQuery(colName, [], [{ field, dir }]),
      limit: (n) => makeQuery(colName, [], [], n),
      get: async () => makeQuery(colName).get(),
    }),
    getAll: async (...refs) => Promise.all(refs.map((r) => r.get())),
    batch: () => {
      const ops = [];
      return {
        update: (ref, data) => ops.push(() => ref.update(data)),
        delete: (ref) => ops.push(() => ref.delete()),
        set: (ref, data, opts) => ops.push(() => ref.set(data, opts)),
        commit: async () => {
          for (const op of ops) await op();
        },
      };
    },
    _reset: () => {
      collections.clear();
      autoIdCounter = 1;
    },
  };
}

export function installFirebaseTestMocks(mockDb, tokenMap = {}) {
  __setFirebaseTestOverrides({
    db: mockDb,
    auth: {
      verifyIdToken: async (token) => {
        if (!tokenMap[token]) {
          // same shape as a real Firebase Admin error
          throw Object.assign(new Error("Invalid mock Firebase ID token"), { code: "auth/argument-error" });
        }
        return tokenMap[token];
      },
      deleteUser: async () => {},
    },
  });
}
