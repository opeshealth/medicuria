// The hospital's journeys step by step, with the settings that govern each step (M29-S01, "Workflows").
import data from "./workflows.json" with {type:"json"};
export type WorkflowStep={id:string;en:string;fr:string;/** Who does the step, in words. */whoEn:string;whoFr:string;module:string;/** The page where the step is done. */route:string;/** Keys of the settings register, the most important first. */settings:string[]};
export type Workflow={id:string;/** Lucide icon name. */icon:string;en:string;fr:string;introEn:string;introFr:string;modules:string[];steps:WorkflowStep[]};
export const WORKFLOWS:readonly Workflow[]=data;
const journeys=new Map<string,string[]>();
for(const w of WORKFLOWS)for(const s of w.steps)for(const key of s.settings){
 const ids=journeys.get(key)??[];
 if(!ids.includes(w.id))journeys.set(key,[...ids,w.id]);
}
/** The journeys a setting belongs to, in the order they are shown; empty when it governs none. */
export const workflowsOf=(key:string):string[]=>[...(journeys.get(key)??[])];
