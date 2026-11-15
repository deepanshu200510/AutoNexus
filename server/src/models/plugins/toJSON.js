/**
 * Makes every model serialize the way the React app expects:
 *  - `id` (string) instead of Mongo's `_id`
 *  - no `__v`
 *  - virtuals included (e.g. a vehicle's computed `health`)
 *  - any field marked `private: true` in the schema is stripped
 */
module.exports = function toJSONPlugin(schema) {
    const privatePaths = Object.keys(schema.paths).filter(p => schema.paths[p].options && schema.paths[p].options.private);

    const existing = schema.get("toJSON") || {};
    const previousTransform = existing.transform;

    schema.set("toJSON", {
        ...existing,
        virtuals: true,
        versionKey: false,
        transform(doc, ret, options) {
            ret.id = String(ret._id);
            delete ret._id;
            privatePaths.forEach(path => delete ret[path]);
            if (typeof previousTransform === "function") return previousTransform(doc, ret, options);
            return ret;
        }
    });
};
