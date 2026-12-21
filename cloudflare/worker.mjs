// Retire the relay for clients that still have the old page open.
export default {fetch(){return new Response(null,{status:410})}};
