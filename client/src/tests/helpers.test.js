import { cn, getInitials, calcMatch, getConnectionStatus } from "@/utils/helpers";

describe("utils", () => {
  describe("cn", () => {
    it("should merge class names correctly", () => {
      expect(cn("class1", "class2")).toBe("class1 class2");
      expect(cn("class1", { class2: true, class3: false })).toBe("class1 class2");
    });
    it("should handle Tailwind CSS class merges", () => {
      expect(cn("px-2 py-1", "p-4")).toBe("p-4");
    });
  });

  describe("getInitials", () => {
    it("should extract two-letter uppercase initials", () => {
      expect(getInitials("Rahul Sharma")).toBe("RS");
      expect(getInitials("Amar")).toBe("A");
      expect(getInitials("")).toBe("??");
    });
  });

  describe("calcMatch", () => {
    it("should calculate compatibility percentage based on matching fields", () => {
      const me = { cleanliness: "high", college: "IIT" };
      const other = { cleanliness: "high", college: "IIT" };
      expect(calcMatch(me, other)).toBe(100);
    });

    it("should return default if either profile is missing", () => {
      expect(calcMatch(null, {})).toBe(50);
    });
  });

  describe("getConnectionStatus", () => {
    it("should determine accepted, pending, or none connection status", () => {
      const connections = {
        accepted: [{ requester: "123", recipient: "456", _id: "conn1" }],
        pendingIncoming: [{ requester: "789", _id: "conn2" }],
        pendingOutgoing: [{ recipient: "999", _id: "conn3" }],
      };

      expect(getConnectionStatus(connections, "456").status).toBe("accepted");
      expect(getConnectionStatus(connections, "789").status).toBe("pending_received");
      expect(getConnectionStatus(connections, "999").status).toBe("pending_sent");
      expect(getConnectionStatus(connections, "000").status).toBe("none");
    });
  });
});