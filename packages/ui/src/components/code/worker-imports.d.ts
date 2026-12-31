declare module 'monaco-editor/*?worker' {
  const WorkerFactory: new () => Worker;
  export default WorkerFactory;
}
