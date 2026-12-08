// התראות באפליקציה: לכולם (בלי נמענים), ואישיות - רק למי שהן נשלחו אליו
const visibleTo = (userId) => ({
  $or: [
    { recipients: { $exists: false } },
    { recipients: null },
    { recipients: { $size: 0 } },
    ...(userId ? [{ recipients: userId }] : [])
  ]
});

module.exports = { visibleTo };
