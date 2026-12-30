for (const draw of [
	'drawArrays',
	'drawElements',
	'drawArraysInstanced',
	'drawElementsInstanced',
	'drawRangeElements'
])
	WebGL2RenderingContext.prototype[draw] = () => {};
